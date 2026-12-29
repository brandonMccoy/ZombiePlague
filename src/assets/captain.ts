import * as THREE from 'three';
import { SHELLS } from '../data/captain';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The Captain made by art/captain.py, the net over him, a clump of barnacles, and his anchor.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/captainstage.ts.
 */
const pictures = import.meta.glob<string>('./models/captain_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/captain_*/*.json', { query: '?url&pack', import: 'default', eager: true });

type PartId = 'body' | 'net' | 'anchor' | 'shell';
const IDS: readonly PartId[] = ['body', 'net', 'anchor', 'shell'];
/** `tail` and `skirt` belong to his coat, the left and the right half of it. */
export type CaptainBone = Joint | 'clawL' | 'clawR' | 'jaw' | 'beard' | 'tailL' | 'tailR' | 'skirtL' | 'skirtR';
export const CAPTAIN_BONES: readonly CaptainBone[] = [...JOINTS, 'clawL', 'clawR', 'jaw', 'beard', 'tailL', 'tailR', 'skirtL', 'skirtR'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jaw: 'head', beard: 'jaw', tailL: 'hips', tailR: 'hips', skirtL: 'tailL', skirtR: 'tailR' } as Record<CaptainBone, CaptainBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<CaptainBone, string>>;

const parts = {} as Record<PartId, Part>;
const hasCaptain = IDS.every((p) => `./models/captain_${p}/captain_${p}.json` in shapes);
export async function loadCaptain(): Promise<void> {
  if (hasCaptain) await Promise.all(IDS.map(async (id) => { parts[id] ??= await readPart(`./models/captain_${id}/`, `captain_${id}`, shapes, pictures, id === 'body' || id === 'net' ? CAPTAIN_BONES : ['hips']); }));
}
export const captainReady = (): boolean => IDS.every((p) => parts[p]);

export interface CaptainSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: how much blood is on him, and how much river still runs off him. */
  blood: { value: number }; wet: { value: number };
  /** Seconds since his net was torn off, or below zero. */
  drop: { value: number };
}
export const captainSkin = (): CaptainSkin => ({ ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, wet: { value: 0 }, drop: { value: -1 } });

function material({ map, relief }: Part, id: PartId, skin: CaptainSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: id === 'body' ? THREE.DoubleSide : THREE.FrontSide, metalness: id === 'anchor' ? 0.35 : 0 });
  m.normalScale.set(1.1, -1.1);
  // Weed and river mud lie on them; clean ones would outshine him.
  if (id === 'shell') m.color.set(0x8f8f7c);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float drop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    // Torn off, the net falls where he stood and lies there in a heap.
    if (id === 'net') s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `if (drop > 0.0) { float low = 0.012 + 0.05 * (0.5 + 0.5 * sin(position.x * 23.0 + position.y * 31.0) * sin(position.z * 19.0 - position.y * 17.0)); float was = transformed.y; transformed.y = max(low, was + 0.5 * drop - 2.3 * drop * drop); transformed.xz += (position.xz * 0.5 + vec2(sin(position.y * 9.0), cos(position.y * 7.0)) * 0.17) * min(1.0, drop * 1.4); }
      #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, wet; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 7.0) * 0.5 + lumps(vRest * 19.0) * 0.3 + lumps(vRest * 53.0) * 0.2;
        ${id === 'body' ? `float soaked = smoothstep(0.0, 0.10, blood * 0.62 + smoothstep(-0.05, 0.10, vRest.z) * 0.06 * step(0.01, blood) - rough3) * smoothstep(1.92, 1.75, vRest.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.020, 0.0026, 0.0020), vec3(0.075, 0.0050, 0.0036), smoothstep(0.35, 0.6, rough3)) * (0.55 + dot(diffuseColor.rgb, vec3(0.8))), soaked * 0.8);
        wet3 = max(soaked * 0.40, wet * (0.35 + 0.35 * smoothstep(0.4, 0.6, lumps(vec3(vRest.x * 30.0, vRest.y * 4.0, vRest.z * 30.0)))));
        diffuseColor.rgb *= 1.0 - 0.28 * wet;
        // The one eye he has left shines like that of a fish.
        glow3 += vec3(0.42, 0.75, 0.62) * smoothstep(0.0135, 0.006, distance(vRest, vec3(0.032, 1.7075, 0.1335))) * 1.6;` : ''}${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.4;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.16, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `captain-${id}`;
  return m;
}

const DOWN = new THREE.Vector3(0, -1, 0);
type Bones = Record<CaptainBone, THREE.Bone>;

/** Where a clump of barnacles grows: on which bone, where on him, which way, and how big. The last ones to go are on his shoulders. */
const CLUMPS: readonly [CaptainBone, number, number, number, number, number, number, number][] = [
  ['chest', 0.10, 1.22, -0.17, 0.3, 0.1, -1, 1.1], ['armL', 0.33, 1.42, 0.02, 0.7, 0.7, 0.1, 0.95], ['spine', -0.14, 1.16, 0.24, -0.4, 0, 1, 0.9], ['thighL', 0.25, 0.80, 0.08, 1, 0.1, 0.4, 1], ['foreR', -0.44, 1.30, 0.03, -0.6, 0.8, -0.3, 0.8],
  ['chest', -0.10, 1.44, -0.17, -0.2, 0.5, -1, 1.25], ['chest', 0.12, 1.36, 0.22, 0.3, 0.2, 1, 0.95], ['clavR', -0.21, 1.575, 0.01, -0.25, 1, 0, 1.35],
];

/** Him, unposed. He has the joints of every other person in the game, so whatever moves them moves him too. */
export class CaptainMan {
  readonly root = new THREE.Group();
  readonly bones: Bones;
  /** Where each joint is while he stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  readonly mesh: THREE.SkinnedMesh; readonly net: THREE.SkinnedMesh; readonly clumps: THREE.Mesh[] = [];
  /** The net has bones of its own, so that it can stay behind. */
  private readonly own: Bones; private readonly heap = new THREE.Group();
  private readonly fix = {} as Record<CaptainBone, THREE.Quaternion>; private readonly unfix = {} as Record<CaptainBone, THREE.Quaternion>;

  constructor(skin: CaptainSkin) {
    const { at } = this, made = parts.body.data.bones as Record<CaptainBone, { at: number[]; tip: number[] }>;
    for (const b of CAPTAIN_BONES) { at[b] = new THREE.Vector3(...made[b].at); at[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const j of CAPTAIN_BONES) { const end = ENDS[j]; this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion(); this.unfix[j] = this.fix[j].clone().invert(); }
    const tree = (): Bones => { const all = {} as Bones; for (const j of CAPTAIN_BONES) { const parent = HANGS[j], b = (all[j] = new THREE.Bone()); b.position.copy(at[j]); if (parent) { b.position.sub(at[parent]); all[parent].add(b); } } return all; };
    this.bones = tree(); this.own = tree(); this.root.add(this.bones.hips); this.heap.add(this.own.hips);
    const bind = (part: PartId, bones: Bones) => { const m = new THREE.SkinnedMesh(parts[part].shape, material(parts[part], part, skin)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.bind(new THREE.Skeleton(CAPTAIN_BONES.map((b) => bones[b]), CAPTAIN_BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z))), new THREE.Matrix4()); return m; };
    this.mesh = bind('body', this.bones); this.root.add(this.mesh); this.net = bind('net', this.own); this.heap.add(this.net);
    const shell = material(parts.shell, 'shell', skin);
    for (const [bone, x, y, z, u, v, w, size] of CLUMPS.slice(0, SHELLS.many)) { const m = new THREE.Mesh(parts.shell.shape, shell); m.castShadow = true; m.position.set(x, y, z).sub(at[bone]); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(u, v, w).normalize()); m.rotateY(this.clumps.length * 1.9); m.scale.setScalar(size); this.bones[bone].add(m); this.clumps.push(m); }
  }
  /** What the net hangs in. Put it beside `root`. */
  get rags(): THREE.Object3D { return this.heap; }
  /** Puts the net where he is. Without this it stays where it was. */
  dress(): void {
    this.heap.position.copy(this.root.position); this.heap.quaternion.copy(this.root.quaternion); this.heap.scale.copy(this.root.scale);
    for (const j of CAPTAIN_BONES) { this.own[j].position.copy(this.bones[j].position); this.own[j].quaternion.copy(this.bones[j].quaternion); }
  }
  /** His anchor, its ring at the origin and the rest of it below. In metres. */
  static anchor(skin: CaptainSkin): THREE.Mesh { const m = new THREE.Mesh(parts.anchor.shape, material(parts.anchor, 'anchor', skin)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }
  static clump(skin: CaptainSkin): THREE.Mesh { const m = new THREE.Mesh(parts.shell.shape, material(parts.shell, 'shell', skin)); m.castShadow = true; return m; }
  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }
  /** Turns a joint, relative to the one it hangs from. */
  turn(j: CaptainBone, q: THREE.Quaternion): void { const parent = HANGS[j], b = this.bones[j].quaternion; b.copy(q).multiply(this.fix[j]); if (parent) b.premultiply(this.unfix[parent]); }
  /** How a part is turned in the world, as `turn` counts it: hanging limbs point down, everything faces +z. */
  way(j: CaptainBone, out: THREE.Quaternion): THREE.Quaternion { return this.bones[j].getWorldQuaternion(out).multiply(this.unfix[j]); }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); (this.net.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); this.net.skeleton.dispose(); }
}
