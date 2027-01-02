import * as THREE from 'three';
import { SHELLS } from '../data/captain';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The Captain that Brandon made, his anchor, his foghorn and his lantern, see art/tripo_captain.py, and the net over him and a clump of barnacles, see art/captain.py.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/captainstage.ts.
 */
const pictures = import.meta.glob<string>('./models/captain_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/captain_*/*.json', { query: '?url&pack', import: 'default', eager: true });

type PartId = 'body' | 'net' | 'anchor' | 'shell' | 'horn' | 'lantern';
const IDS: readonly PartId[] = ['body', 'net', 'anchor', 'shell', 'horn', 'lantern'];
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
  /** How bright his lantern burns, 1 at rest and 0 when it is out. */
  flame: { value: number };
}
export const captainSkin = (): CaptainSkin => ({ ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, wet: { value: 0 }, drop: { value: -1 }, flame: { value: 1 } });

function material({ map, relief }: Part, id: PartId, skin: CaptainSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, metalness: id === 'anchor' || id === 'horn' || id === 'lantern' ? 0.3 : 0 });
  m.normalScale.set(1.1, -1.1);
  // Weed and river mud lie on them; clean ones would outshine him.
  if (id === 'shell') m.color.set(0xb4b4a8);
  if (id === 'net') m.color.set(0x8a857a);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float drop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    // Torn off, the net falls where he stood and lies there in a heap.
    if (id === 'net') s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `if (drop > 0.0) { float low = 0.012 + 0.05 * (0.5 + 0.5 * sin(position.x * 23.0 + position.y * 31.0) * sin(position.z * 19.0 - position.y * 17.0)); float was = transformed.y; transformed.y = max(low, was + 0.5 * drop - 2.3 * drop * drop); transformed.xz += (position.xz * 0.5 + vec2(sin(position.y * 9.0), cos(position.y * 7.0)) * 0.17) * min(1.0, drop * 1.4); }
      #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, wet, flame; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 7.0) * 0.5 + lumps(vRest * 19.0) * 0.3 + lumps(vRest * 53.0) * 0.2;
        ${id === 'body' ? `float soaked = smoothstep(0.0, 0.10, blood * 0.62 + smoothstep(-0.05, 0.10, vRest.z) * 0.06 * step(0.01, blood) - rough3) * smoothstep(1.92, 1.75, vRest.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.020, 0.0026, 0.0020), vec3(0.075, 0.0050, 0.0036), smoothstep(0.35, 0.6, rough3)) * (0.55 + dot(diffuseColor.rgb, vec3(0.8))), soaked * 0.8);
        wet3 = max(soaked * 0.40, wet * (0.35 + 0.35 * smoothstep(0.4, 0.6, lumps(vec3(vRest.x * 30.0, vRest.y * 4.0, vRest.z * 30.0)))));
        diffuseColor.rgb *= 1.0 - 0.28 * wet;
        // The one eye he has left shines like that of a fish.
        glow3 += vec3(0.42, 0.75, 0.62) * smoothstep(0.0135, 0.006, distance(vRest, vec3(${found().eye.map((v) => v.toFixed(4)).join(', ')}))) * 1.6;` : ''}${id === 'lantern' ? shine() : ''}${AILS}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.16, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `captain-${id}`;
  return m;
}

/** The fire behind the glass: dirt and cracks stay dark in front of it, and the bars catch some of it. */
function shine(): string {
  const [wide, low, high] = (parts.lantern.data as unknown as { glass: number[] }).glass.map((v) => v.toFixed(4)), middle = ((Number(low) + Number(high)) / 2).toFixed(4);
  return `
        float off3 = length(vRest.xz), tall3 = smoothstep(${low}, ${low} + 0.012, vRest.y) * smoothstep(${high}, ${high} - 0.012, vRest.y), pane = tall3 * smoothstep(${wide} + 0.003, ${wide} - 0.001, off3);
        float clear3 = smoothstep(0.01, 0.16, dot(diffuseColor.rgb, vec3(0.4, 0.5, 0.1))), heart3 = exp(-pow((vRest.y - ${middle}) / 0.10, 2.0));
        glow3 += flame * (pane * clear3 * mix(vec3(1.5, 0.42, 0.05), vec3(3.6, 1.55, 0.30), heart3) + tall3 * (1.0 - pane) * vec3(0.16, 0.05, 0.008));`;
}

const DOWN = new THREE.Vector3(0, -1, 0);
type Bones = Record<CaptainBone, THREE.Bone>;

/** What art/tripo_captain.py found on his skin: his eye, where the foot of the foghorn stands, where the lantern hangs and where its hook goes into his side, and the clumps of barnacles: on which bone, where, which way, and how big. */
interface Found { eye: number[]; perch: number[]; hip: number[]; belt: number[]; clumps: [CaptainBone, number, number, number, number, number, number, number][] }
const found = (): Found => parts.body.data as unknown as Found;

/** His foghorn points a little away from his face. */
const ASIDE = 0.24;

/** Him, unposed. He has the joints of every other person in the game, so whatever moves them moves him too. */
export class CaptainMan {
  readonly root = new THREE.Group();
  readonly bones: Bones;
  /** Where each joint is while he stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  readonly mesh: THREE.SkinnedMesh; readonly net: THREE.SkinnedMesh; readonly clumps: THREE.Mesh[] = [];
  /** Where he carries his lantern, and where his foghorn sounds from. Both while he stands. */
  readonly hip = new THREE.Vector3(...found().hip); readonly mouth = new THREE.Vector3(...found().perch).add(new THREE.Vector3(...(parts.horn.data as unknown as { mouth: number[] }).mouth).applyAxisAngle(new THREE.Vector3(0, 1, 0), ASIDE));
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
    const horn = new THREE.Mesh(parts.horn.shape, material(parts.horn, 'horn', skin)); horn.castShadow = horn.receiveShadow = true; horn.position.set(...(found().perch as [number, number, number])).sub(at.chest); horn.rotation.y = ASIDE; this.bones.chest.add(horn);
    const belt = new THREE.Vector3(...found().belt), long = belt.distanceTo(this.hip), hook = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, long, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.62, metalness: 0.45 })); hook.castShadow = true; hook.position.lerpVectors(belt, this.hip, 0.5).sub(at.hips); this.bones.hips.add(hook);
    const shell = material(parts.shell, 'shell', skin);
    for (const [bone, x, y, z, u, v, w, size] of found().clumps.slice(0, SHELLS.many)) { const m = new THREE.Mesh(parts.shell.shape, shell); m.castShadow = true; m.position.set(x, y, z).sub(at[bone]); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(u, v, w).normalize()); m.rotateY(this.clumps.length * 1.9); m.scale.setScalar(size); this.bones[bone].add(m); this.clumps.push(m); }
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
  /** His lantern, its ring at the origin and the rest of it below. In metres. */
  static lantern(skin: CaptainSkin): THREE.Mesh { const m = new THREE.Mesh(parts.lantern.shape, material(parts.lantern, 'lantern', skin)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }
  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }
  /** Turns a joint, relative to the one it hangs from. */
  turn(j: CaptainBone, q: THREE.Quaternion): void { const parent = HANGS[j], b = this.bones[j].quaternion; b.copy(q).multiply(this.fix[j]); if (parent) b.premultiply(this.unfix[parent]); }
  /** How a part is turned in the world, as `turn` counts it: hanging limbs point down, everything faces +z. */
  way(j: CaptainBone, out: THREE.Quaternion): THREE.Quaternion { return this.bones[j].getWorldQuaternion(out).multiply(this.unfix[j]); }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); (this.net.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); this.net.skeleton.dispose(); }
}
