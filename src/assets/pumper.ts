import * as THREE from 'three';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The gas station attendant made by Brandon in Tripo3D, see art/tripo_pumper.py: as he comes out of his store, and what is left of him in the end.
 * The nozzle in his right fist is his own, on a bone of its own. The older one made by art/pumper.py works too: he has none, and holds one of the station's.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/pumperstage.ts.
 */
const pictures = import.meta.glob<string>('./models/pumper_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/pumper_*/*.json', { query: '?url&pack', import: 'default', eager: true });

type PartId = 'body' | 'char';
const IDS: readonly PartId[] = ['body', 'char'];
/** His fingers have a joint more than those of other people. */
export type PumperBone = Joint | 'clawL' | 'clawR' | 'jaw' | 'nozzle';
export const PUMPER_BONES: readonly PumperBone[] = [...JOINTS, 'clawL', 'clawR', 'jaw', 'nozzle'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jaw: 'head', nozzle: 'handR' } as Record<PumperBone, PumperBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<PumperBone, string>>;

const parts = {} as Record<PartId, Part>;
const hasPumper = IDS.every((p) => `./models/pumper_${p}/pumper_${p}.json` in shapes);
export async function loadPumper(): Promise<void> {
  if (hasPumper) await Promise.all(IDS.map(async (id) => { parts[id] ??= await readPart(`./models/pumper_${id}/`, `pumper_${id}`, shapes, pictures, PUMPER_BONES); }));
}
export const pumperReady = (): boolean => IDS.every((p) => parts[p]);

export interface PumperSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: soaked in blood. */
  blood: { value: number };
  /** How much the cracks in his burns glow. 1 is embers under ash. */
  embers: { value: number };
  /** 0 to 1: how far the fire has eaten him. */
  charred: { value: number };
  time: { value: number };
}

function material({ map, relief, data }: Part, id: PartId, skin: PumperSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.4 });
  const own = 'own' in data;   // Brandon's has no cracks while he lives, and blood could be taken for them.
  m.normalScale.set(1.2, -1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, time, embers, charred; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 6.0) * 0.5 + lumps(vRest * 17.0) * 0.3 + lumps(vRest * 47.0) * 0.2;
        // Cracks are painted in the only true orange on him.
        float hot3 = ${own && id === 'body' ? '0.0' : '1.0'} * smoothstep(0.05, 0.22, diffuseColor.r) * smoothstep(0.10, 0.03, diffuseColor.b / max(0.001, diffuseColor.r)) * smoothstep(0.07, 0.11, diffuseColor.g / max(0.001, diffuseColor.r));
        float breath3 = 0.55 + 0.45 * sin(time * 2.6 + lumps(vRest * 9.0) * 9.0);
        glow3 += vec3(1.0, 0.20, 0.02) * hot3 * embers * breath3;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.010, 0.006), hot3 * smoothstep(0.5, 0.0, embers) * 0.9);
        ${id === 'body' ? `float soaked = smoothstep(0.0, 0.16, blood * 0.9 - rough3);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.012, 0.0022, 0.0018), vec3(0.060, 0.0036, 0.0028), smoothstep(0.35, 0.6, rough3)) * (0.45 + dot(diffuseColor.rgb, vec3(1.4))), soaked * 0.75);
        wet3 = soaked * 0.6;
        // Fire eats him from the feet up, with a glowing edge.
        float eaten3 = charred * 2.7 - vRest.y - (rough3 - 0.5) * 0.9;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.0085, 0.0075) * (0.5 + rough3), smoothstep(-0.05, 0.12, eaten3));
        glow3 += vec3(1.0, 0.24, 0.03) * smoothstep(0.16, 0.0, abs(eaten3)) * step(0.001, charred) * 1.2;` : ''}${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.4;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.2, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `pumper-${id}${own ? '-own' : ''}`;
  return m;
}

const DOWN = new THREE.Vector3(0, -1, 0);

/** Him, unposed. He has the joints of every other person in the game, so whatever moves them moves him too. */
export class Pumper {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<PumperBone, THREE.Bone>;
  /** Where each joint is while he stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  /** How the nozzle that is part of him lies in his right hand, seen from that hand: the middle of its handle, and which way it points. */
  readonly hold: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;
  /** Seen from the middle of its handle and the way it points: where the fuel comes out, where the hose goes in, and which way it leaves. */
  readonly nozzle = { muzzle: new THREE.Vector3(0, 0.03, 0.19), hose: new THREE.Vector3(0, -0.03, -0.11), back: new THREE.Vector3(0, 0, -1) };
  /** Between his lips, seen from the joint of his head. */
  readonly mouth = new THREE.Vector3(0, -0.045, 0.10);
  private readonly meshes: THREE.SkinnedMesh[];
  private readonly fix = {} as Record<PumperBone, THREE.Quaternion>;
  private readonly unfix = {} as Record<PumperBone, THREE.Quaternion>;

  constructor(skin: PumperSkin) {
    const { bones, at } = this, data = parts.body.data as unknown as { bones: Record<PumperBone, { at: number[]; tip: number[] }>; own?: boolean; hose: number[]; ahead: number[]; mouth: number[] }, made = data.bones, point = (a: number[]) => new THREE.Vector3(...a);
    for (const b of PUMPER_BONES) { const m = made[b] ?? made.handR; at[b] = point(m.at); at[`tip.${b}`] = point(m.tip); }
    for (const j of PUMPER_BONES) {
      const parent = HANGS[j], end = ENDS[j], b = (bones[j] = new THREE.Bone());
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); bones[parent].add(b); }
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    if (data.own) {
      // Everybody else's arms were made with the thumbs ahead. His right one was made with the thumb out to the side, along the nozzle, and his forearm turns halfway there.
      const thumb = point(data.ahead).sub(point(data.hose)).applyQuaternion(this.fix.handR), twist = Math.atan2(thumb.x, thumb.z);
      for (const [j, share] of [['foreR', 0.5], ['handR', 1], ['gripR', 1], ['clawR', 1]] as const) { this.fix[j].premultiply(new THREE.Quaternion().setFromAxisAngle(DOWN, twist * share)); this.unfix[j].copy(this.fix[j]).invert(); }
      // It points where its mouth is, with his wrist above it.
      const z = at['tip.nozzle'].clone().sub(at.nozzle).normalize(), y = at.handR.clone().sub(at.nozzle), x = y.cross(z).normalize(), rest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)), away = rest.clone().invert();
      this.hold = { at: at.nozzle.clone().sub(at.handR).applyQuaternion(this.fix.handR), turn: this.fix.handR.clone().multiply(rest) };
      this.nozzle.muzzle.copy(at['tip.nozzle']).sub(at.nozzle).applyQuaternion(away);
      this.nozzle.hose.copy(point(data.hose)).sub(at.nozzle).applyQuaternion(away);
      this.nozzle.back.copy(point(data.hose)).sub(point(data.ahead)).normalize().applyQuaternion(away);
      this.mouth.copy(point(data.mouth)).sub(at.head);
    }
    const skeleton = new THREE.Skeleton(PUMPER_BONES.map((b) => bones[b]), PUMPER_BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z)));
    this.root.add(bones.hips);
    this.meshes = IDS.map((id) => {
      const mesh = new THREE.SkinnedMesh(parts[id].shape, material(parts[id], id, skin));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.root.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
      return mesh;
    });
    this.show('body');
  }

  show(id: PartId): void { this.meshes.forEach((m, i) => { m.visible = IDS[i] === id; }); }

  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: PumperBone, q: THREE.Quaternion): void {
    const parent = HANGS[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }

  /** How a part is turned in the world, as `turn` counts it: hanging limbs point down, everything faces +z. */
  way(j: PumperBone, out: THREE.Quaternion): THREE.Quaternion { return this.bones[j].getWorldQuaternion(out).multiply(this.unfix[j]); }

  dispose(): void { for (const m of this.meshes) (m.material as THREE.Material).dispose(); this.meshes[0].skeleton.dispose(); }
}
