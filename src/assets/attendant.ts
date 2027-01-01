import * as THREE from 'three';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The parking attendant that Brandon made in Tripo3D, see art/tripo_attendant.py: as a man, as what he turns into, that with its chest open, and who slides out of it.
 * The one made by art/attendant.py can take his place. He has no other body for his end, and a `cage` inside that opens.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/attendantstage.ts.
 */
const pictures = import.meta.glob<string>('./models/attendant_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/attendant_*/*.json', { query: '?url&pack', import: 'default', eager: true });

/** The files show a man of 1.8 metres. This makes the big one five metres tall on his knuckles. */
export const ATTENDANT_SCALE = 3.3;
type PartId = 'man' | 'body' | 'cage' | 'open' | 'host';
/** He is Brandon's own. */
export const ATTENDANT_OWN = './models/attendant_open/attendant_open.json' in shapes;
const IDS: readonly PartId[] = ATTENDANT_OWN ? ['man', 'body', 'open', 'host'] : ['man', 'body', 'cage'];
/** His fingers have a joint more than those of other people. */
export type AttendantBone = Joint | 'clawL' | 'clawR' | 'jaw';
export const ATTENDANT_BONES: readonly AttendantBone[] = [...JOINTS, 'clawL', 'clawR', 'jaw'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jaw: 'head' } as Record<AttendantBone, AttendantBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<AttendantBone, string>>;
const CAGE = ['chest', 'ribL', 'ribR'] as const;

const parts = {} as Record<PartId, Part>;
const hasAttendant = IDS.every((p) => `./models/attendant_${p}/attendant_${p}.json` in shapes);
export async function loadAttendant(): Promise<void> {
  if (hasAttendant) await Promise.all(IDS.map(async (id) => { parts[id] ??= await readPart(`./models/attendant_${id}/`, `attendant_${id}`, shapes, pictures, id === 'cage' ? CAGE : ATTENDANT_BONES); }));
}
export const attendantReady = (): boolean => IDS.every((p) => parts[p]);

export interface AttendantSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: soaked in blood. */
  blood: { value: number };
  /** Swollen from inside, 0 to 1 and over. */
  swell: { value: number };
  /** How far his chest is open, 0 to 1. */
  open: { value: number };
  /** Without his skin, 0 to 1. */
  raw: { value: number };
  time: { value: number };
}
export const attendantSkin = (): AttendantSkin => ({ ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, blood: { value: 0 }, swell: { value: 0 }, open: { value: 0 }, raw: { value: 0 }, time: { value: 0 } });

function material({ map, relief }: Part, id: PartId, skin: AttendantSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.normalScale.set(1.2, -1.2);
  const big = id === 'body' || id === 'open', old = !ATTENDANT_OWN;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float swell, time;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRest = position;
        ${big ? `// Muscles that will not stop growing: lumps that rise and crawl under his skin.
        float beef = max(smoothstep(0.25, 0.45, abs(position.x)) * smoothstep(1.15, 0.95, abs(position.x)), ${id === 'open' ? '0.0' : 'smoothstep(0.8, 1.0, position.y) * smoothstep(1.62, 1.5, position.y)'});
        transformed += normal * swell * beef * (0.03 + 0.045 * sin(position.y * 17.0 + time * 7.0) * sin(position.x * 15.0 - time * 5.0) + 0.02 * sin(position.z * 31.0 + time * 11.0));` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, time, open, raw; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 6.0) * 0.5 + lumps(vRest * 17.0) * 0.3 + lumps(vRest * 47.0) * 0.2;
        ${id === 'body' && old ? `float gash = 1.0;
        if (open > 0.0) {
          vec2 hole = (vRest.xy - vec2(0.0, 1.27)) / vec2(0.02 + 0.165 * open, 0.13 + 0.10 * open);
          gash = length(hole) - 1.0 + (lumps(vRest * 19.0) - 0.5) * 0.35;
          if (vRest.z > 0.08 && gash < 0.0) discard;
          gash = vRest.z > 0.08 ? gash : 1.0;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.006, 0.005), smoothstep(0.28, 0.02, gash)); wet3 = smoothstep(0.3, 0.05, gash) * 0.8;` : ''}
        ${id === 'man' && old ? `// What is left of him: no skin, his clothes gone into the flesh.
        float strand3 = lumps(vec3(vRest.x * 90.0, vRest.y * 14.0, vRest.z * 90.0)), under3 = dot(diffuseColor.rgb, vec3(0.4));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.09, 0.008, 0.006), vec3(0.24, 0.040, 0.034), strand3) * (0.6 + under3) + diffuseColor.rgb * 0.10, raw); wet3 = raw * 0.9;` : ''}
        float soaked = smoothstep(0.0, 0.16, blood * 0.95 - rough3${id === 'man' ? ' + (1.0 - raw) * (smoothstep(0.34, 0.05, distance(vRest, vec3(-0.07, 1.50, 0.02))) * 0.8 - 0.35)' : ''});
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.012, 0.0022, 0.0018), vec3(0.060, 0.0036, 0.0028), smoothstep(0.35, 0.6, rough3)) * (0.45 + dot(diffuseColor.rgb, vec3(1.4))), soaked * 0.8);
        wet3 = max(wet3, soaked * 0.6);${AILS}
        // His vest throws back whatever light there is.
        float lime = smoothstep(0.02, 0.12, min(diffuseColor.r, diffuseColor.g) - diffuseColor.b * 2.2) * step(diffuseColor.r, diffuseColor.g);
        glow3 += diffuseColor.rgb * lime * ${id === 'man' ? '(1.0 - raw) * ' : ''}0.16;
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.4;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * clamp(texture2D(normalMap, vNormalMapUv).b, 0.08, 1.0), 0.2, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `attendant-${id}`;
  return m;
}

const less1 = new THREE.Matrix4(), DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Him, unposed, as the man or as the big one. He has the joints of every other person in the game, so whatever moves them moves him too.
 * Each bone of the big one can be anywhere between what it was on the man, 0, and full size, 1, and over.
 */
export class Attendant {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<AttendantBone, THREE.Bone>;
  /** Where each joint is while he stands, the way he is grown now. */
  readonly at: Record<string, THREE.Vector3> = {};
  readonly mesh: THREE.SkinnedMesh;
  /** 0 to 1 and over for each bone. Call `resize` after a change. */
  readonly grown = Object.fromEntries(ATTENDANT_BONES.map((b) => [b, 1])) as Record<AttendantBone, number>;
  private readonly fix = {} as Record<AttendantBone, THREE.Quaternion>;
  private readonly unfix = {} as Record<AttendantBone, THREE.Quaternion>;
  /** Hangs from each bone and only carries its size, so that what hangs from the bone keeps its own. */
  private readonly flesh = {} as Record<AttendantBone, THREE.Bone>;
  private readonly full: Record<string, THREE.Vector3> = {};
  private readonly man: Record<AttendantBone, { at: THREE.Vector3; less: number[] }> | null = null;
  /** The same one with his chest open, on the same bones. */
  readonly open: THREE.SkinnedMesh | null = null;
  /** The middle of that hollow, seen from the joint of his chest. */
  readonly hollow = new THREE.Vector3();

  constructor(readonly id: 'man' | 'body' | 'host', readonly skin: AttendantSkin) {
    const { data, shape } = parts[id], { bones, at, full } = this, made = data.bones as Record<AttendantBone, { at: number[]; tip: number[] }>;
    for (const b of ATTENDANT_BONES) { full[b] = new THREE.Vector3(...made[b].at); full[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const [k, v] of Object.entries(full)) at[k] = v.clone();
    for (const j of ATTENDANT_BONES) {
      const parent = HANGS[j], end = ENDS[j], b = (bones[j] = new THREE.Bone()), f = (this.flesh[j] = new THREE.Bone());
      b.position.copy(full[j]);
      if (parent) { b.position.sub(full[parent]); bones[parent].add(b); }
      f.matrixAutoUpdate = false; b.add(f);
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(full[end].clone().sub(full[j]).normalize(), DOWN) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    if (data.man) this.man = Object.fromEntries(Object.entries(data.man as Record<string, { at: number[]; less: number[] }>).map(([k, m]) => [k, { at: new THREE.Vector3(...m.at), less: m.less }])) as typeof this.man;
    this.mesh = new THREE.SkinnedMesh(shape, material(parts[id], id, skin));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(bones.hips);
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(ATTENDANT_BONES.map((b) => this.flesh[b]), ATTENDANT_BONES.map((b) => new THREE.Matrix4().makeTranslation(-full[b].x, -full[b].y, -full[b].z))), new THREE.Matrix4());
    if (id !== 'body' || !parts.open) return;
    const torn = (this.open = new THREE.SkinnedMesh(parts.open.shape, material(parts.open, 'open', skin)));
    torn.castShadow = torn.receiveShadow = true; torn.frustumCulled = false;
    this.root.add(torn); torn.bind(this.mesh.skeleton, new THREE.Matrix4());
    this.hollow.set(...(parts.open.data as { hollow: [number, number, number] }).hollow).sub(full.chest);
  }
  /** Puts the one with the open chest in his place, or takes it away. */
  tear(open: boolean): void { if (this.open) { this.open.visible = open; this.mesh.visible = !open; } }

  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: AttendantBone, q: THREE.Quaternion): void {
    const parent = HANGS[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }

  /** Which way the front of a part looks, in the world. */
  ahead(j: AttendantBone, out: THREE.Vector3): THREE.Vector3 { return out.set(0, 0, 1).applyQuaternion(this.unfix[j]).applyQuaternion(this.bones[j].getWorldQuaternion(new THREE.Quaternion())); }

  /** Gives every bone the size `grown` asks for. Bones keep their direction, so poses still fit. */
  resize(): void {
    const { man, full, at, grown, bones, flesh } = this;
    if (!man) return;
    for (const j of ATTENDANT_BONES) {
      const g = grown[j], l = man[j].less, e = less1.elements, parent = HANGS[j], k = (i: number, id: number) => l[i] + (id - l[i]) * g;
      less1.set(k(0, 1), k(1, 0), k(2, 0), 0, k(3, 0), k(4, 1), k(5, 0), 0, k(6, 0), k(7, 0), k(8, 1), 0, 0, 0, 0, 1);
      flesh[j].matrix.fromArray(e); flesh[j].matrixWorldNeedsUpdate = true;
      const b = bones[j].position, p = parent ? grown[parent] : g;
      b.copy(full[j]); if (parent) b.sub(full[parent]);
      const x = man[j].at.x - (parent ? man[parent].at.x : 0), y = man[j].at.y - (parent ? man[parent].at.y : 0), z = man[j].at.z - (parent ? man[parent].at.z : 0);
      b.set(x + (b.x - x) * p, y + (b.y - y) * p, z + (b.z - z) * p);
      at[j].copy(b); if (parent) at[j].add(at[parent]);
      at[`tip.${j}`].copy(full[`tip.${j}`]).sub(full[j]).applyMatrix4(less1).add(at[j]);
    }
  }
  /** Makes parts of him so small that they cannot be seen. */
  hide(list: readonly AttendantBone[]): void { for (const j of list) { this.flesh[j].matrix.makeScale(0.01, 0.01, 0.01); this.flesh[j].matrixWorldNeedsUpdate = true; } }

  dispose(): void { for (const m of [this.mesh, this.open]) (m?.material as THREE.Material | undefined)?.dispose(); this.mesh.skeleton.dispose(); }
}

/** The inside of his chest: a hollow, and two doors of rib and meat. Hangs from the chest of the big one. */
export class Cage {
  readonly mesh: THREE.SkinnedMesh;
  private readonly bones = CAGE.map(() => new THREE.Bone());
  /** The middle of the hollow, seen from the joint of his chest. */
  readonly hollow: THREE.Vector3;

  constructor(skin: AttendantSkin, on: Attendant) {
    const { shape, data } = parts.cage, made = data.bones as Record<string, { at: number[]; tip: number[] }>, at = CAGE.map((b) => new THREE.Vector3(...made[b].at));
    this.hollow = new THREE.Vector3(...made.chest.tip).sub(at[0]);
    this.mesh = new THREE.SkinnedMesh(shape, material(parts.cage, 'cage', skin));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.bones.forEach((b, i) => { if (i) { b.position.copy(at[i]).sub(at[0]); this.bones[0].add(b); } });
    on.bones.chest.add(this.bones[0]);
    on.mesh.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(this.bones, at.map((v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z))), new THREE.Matrix4());
    this.open(0, 0);
  }
  /** `k` is how far its doors have swung, 0 to 1 and a little over. */
  open(k: number, tremble: number): void {
    this.mesh.visible = k > 0;
    this.bones[1].rotation.set(0.1 * tremble, k * 1.75 + tremble * 0.12, 0.08 * k); this.bones[2].rotation.set(-0.08 * tremble, -k * 1.55 + tremble * 0.1, -0.12 * k);
  }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}
