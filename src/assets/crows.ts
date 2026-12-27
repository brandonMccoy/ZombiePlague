import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pictureOf } from './helicopter';
import { open } from './packs';

/** The zombie crows of the film between level 2 and 3, made by art/crow.py: one for the close-up, and one of the hundreds that fly. */
const files = import.meta.glob<string>('./models/crow/*', { query: '?url&pack', import: 'default', eager: true });
const file = (name: string) => files[`./models/crow/${name}`];
export const hasCrows = !!file('crow.glb');

let perched: THREE.SkinnedMesh | null = null, flier: THREE.BufferGeometry | null = null, material: THREE.MeshStandardMaterial | null = null;

/** The relief holds two slopes and the roughness, where three.js looks for a whole normal. */
function feathers(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1) });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(/texture2D\( normalMap, vNormalMapUv \)\.xyz \* 2\.0 - 1\.0/g, 'vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 1.0)'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;');
  };
  m.customProgramCacheKey = () => 'feathers';
  return m;
}

/** Whether they can be drawn by now. */
export const crowsReady = (): boolean => !!perched;

export async function loadCrows(): Promise<void> {
  if (!hasCrows || perched) return;
  const [{ scene }, face, bumps] = await Promise.all([new GLTFLoader().parseAsync((await open(file('crow.glb'))).buffer, ''), pictureOf(file('skin.webp'), THREE.SRGBColorSpace), pictureOf(file('relief.webp'), THREE.NoColorSpace)]);
  material = feathers(); material.map = face; material.normalMap = bumps;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (o instanceof THREE.SkinnedMesh) { perched = o; o.material = material!; }
    else if (o instanceof THREE.Mesh) flier = o.geometry as THREE.BufferGeometry;
  });
  scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
}

/** The one that is seen from a hand's breadth away. It looks to +z, half a metre long, its feet at y = 0. */
export class Crow {
  readonly root = new THREE.Group();
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly rest: Record<string, THREE.Quaternion> = {};
  constructor() {
    const mesh = perched!;
    // There is only one, so it is not copied.
    const top = mesh.parent && !(mesh.parent instanceof THREE.Scene) ? mesh.parent : mesh;
    this.root.add(top);
    for (const b of mesh.skeleton.bones) { const name = ((b.userData.name as string | undefined) ?? b.name).replace(/[._]\d+$/, ''); this.bones[name] = b; this.rest[name] = b.quaternion.clone(); }
  }

  /** Turns of the head in radians (down, to its left, tipped to its left), how far the beak is open, and how far it leans forward. */
  pose(down: number, left: number, tip: number, open: number, lean = 0): void {
    this.root.updateWorldMatrix(true, true);
    this.bend('neck', down * 0.45 + lean, left * 0.4, tip * 0.35);
    this.bend('head', down * 0.55 - lean * 0.6, left * 0.6, tip * 0.65);
    this.bend('jaw', open, 0, 0);
  }

  /** Turns a bone about the axes of the bird, whatever its own are. */
  private bend(name: string, x: number, y: number, z: number): void {
    const b = this.bones[name];
    if (!b) return;
    b.quaternion.copy(this.rest[name]);
    b.updateWorldMatrix(true, false);
    const own = b.getWorldQuaternion(new THREE.Quaternion()), base = this.root.getWorldQuaternion(new THREE.Quaternion());
    const turn = base.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'))).multiply(base.clone().invert());
    // World turn first, then back into the space of the bone.
    b.quaternion.multiply(own.clone().invert().multiply(turn).multiply(own));
    b.updateMatrixWorld(true);
  }
}

/** Hundreds in one draw call. Each has a place, a way it flies, and wings that beat in the shader. */
export class Flock {
  readonly mesh: THREE.InstancedMesh;
  private readonly beat: THREE.InstancedBufferAttribute;
  constructor(readonly count: number) {
    const g = flier!.clone(), m = material!.clone(), base = material!.onBeforeCompile;
    // x: how far the wings are raised, y: how far they are folded.
    this.beat = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('beat', this.beat);
    const flap = (vertex: string) => vertex.replace('#include <common>', '#include <common>\nattribute vec2 beat;').replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float out_ = max(0.0, abs(transformed.x) - 0.03), way = sign(transformed.x), hand = max(0.0, out_ - 0.2);
        // The arm swings, and the hand trails behind it.
        float a = beat.x * 0.9, b = a + (beat.x * 0.25 - 0.35 * beat.y), arm = min(out_, 0.2);
        transformed.x = way * (min(abs(transformed.x), 0.03) + cos(a) * arm + cos(b) * hand * (1.0 - 0.45 * beat.y));
        transformed.y += sin(a) * arm + sin(b) * hand;
        transformed.z -= (0.10 * beat.y + 0.06 * max(0.0, beat.x)) * smoothstep(0.0, 0.4, out_);
        transformed.y -= 0.02 * beat.x;
      }`);
    m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.vertexShader = flap(s.vertexShader); };
    m.customProgramCacheKey = () => 'flock';
    this.mesh = new THREE.InstancedMesh(g, m, count);
    const dark = new THREE.MeshDepthMaterial({ map: material!.map, alphaTest: 0.4, side: THREE.DoubleSide });
    dark.onBeforeCompile = (s) => { s.vertexShader = flap(s.vertexShader); };
    this.mesh.customDepthMaterial = dark;
    this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  set(i: number, matrix: THREE.Matrix4, raised: number, folded = 0): void { this.mesh.setMatrixAt(i, matrix); this.beat.setXY(i, raised, folded); }
  /** Call once all are set. */
  send(count = this.count): void { this.mesh.count = count; this.mesh.instanceMatrix.needsUpdate = true; this.beat.needsUpdate = true; }
}
