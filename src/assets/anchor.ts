import * as THREE from 'three';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The news anchor made by art/tripo_anchor.py, or art/anchor.py before it: him, his hair, which outlives his head, and what is left on his collar.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/anchorstage.ts.
 */
const pictures = import.meta.glob<string>('./models/anchor_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/anchor_*/*.json', { query: '?url&pack', import: 'default', eager: true });

type PartId = 'body' | 'hair' | 'stump';
const IDS: readonly PartId[] = ['body', 'hair', 'stump'];
/** His fingers have a joint more than those of other people. */
export type AnchorBone = Joint | 'clawL' | 'clawR' | 'jawL' | 'jawR' | 'tongue';
export const ANCHOR_BONES: readonly AnchorBone[] = [...JOINTS, 'clawL', 'clawR', 'jawL', 'jawR', 'tongue'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jawL: 'head', jawR: 'head', tongue: 'head' } as Record<AnchorBone, AnchorBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<AnchorBone, string>>;

const parts = {} as Record<PartId, Part>;
const hasAnchor = IDS.every((p) => `./models/anchor_${p}/anchor_${p}.json` in shapes);
export async function loadAnchor(): Promise<void> {
  if (hasAnchor) await Promise.all(IDS.map(async (id) => { parts[id] ??= await readPart(`./models/anchor_${id}/`, `anchor_${id}`, shapes, pictures, ANCHOR_BONES); }));
  // Cut from his body, these share its pictures.
  if (parts.body?.data.own) for (const id of ['hair', 'stump'] as const) { parts[id].map = parts.body.map; parts[id].relief = parts.body.relief; }
}
export const anchorReady = (): boolean => IDS.every((p) => parts[p]);
/** What the file knows about him: how far his mouth stands open in it, radians, where cables leave his jacket, and the middle of his hair. The one of art/anchor.py has none of this. */
export const anchorOwn = (): { open: number; slots: [number, number, number][]; middle: [number, number, number] } | null => (parts.body?.data.own ? (parts.body.data as unknown as ReturnType<typeof anchorOwn>) : null);

export interface AnchorSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: how much blood is on him. */
  blood: { value: number };
  /** 0 to 1: what has run down from his collar. */
  gore: { value: number };
  /** 1 once his head has burst: the body then ends at the neck. */
  gone: { value: number };
  /** 0 to 1: sweat and grease that shines on his make-up. */
  sweat: { value: number };
}
/** Up to here his neck stays. */
const NECK = 1.586;
const cut = (d: Part['data']): string => { const n = d.neck as unknown as [number, number] | undefined; return n ? `${n[0]} - ${n[1].toFixed(3)} * vRest.z + rough3 * 0.012` : `${NECK} + (rough3 - 0.5) * 0.03`; };

function material({ map, relief, data }: Part, id: PartId, skin: AnchorSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.normalScale.set(1.1, -1.1);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, gore, gone, sweat; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 7.0) * 0.5 + lumps(vRest * 19.0) * 0.3 + lumps(vRest * 53.0) * 0.2;
        ${id === 'body' ? `if (gone > 0.5 && vRest.y > ${cut(data)} && abs(vRest.x) < 0.16) discard;
        // It sprays up his front and drips from his chin.
        float front3 = smoothstep(-0.05, 0.08, vRest.z) * 0.10 + smoothstep(1.0, 1.5, vRest.y) * 0.10;
        float soaked = smoothstep(0.0, 0.10, blood * 0.62 + front3 * step(0.01, blood) - rough3);
        float run3 = lumps(vec3(vRest.x * 26.0, vRest.y * 2.6, vRest.z * 26.0));
        soaked = max(soaked, smoothstep(-0.05, 0.05, vRest.y - (1.56 - gore * (0.18 + run3 * 0.62))) * step(0.001, gore) * step(vRest.y, 1.62));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.020, 0.0026, 0.0020), vec3(0.085, 0.0050, 0.0036), smoothstep(0.35, 0.6, rough3)) * (0.55 + dot(diffuseColor.rgb, vec3(0.8))), soaked * 0.82);
        wet3 = max(soaked * 0.42, sweat * smoothstep(1.60, 1.63, vRest.y) * smoothstep(0.35, 0.6, rough3) * 0.55);` : ''}${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.35;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.16, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `anchor-${id}`;
  return m;
}

const DOWN = new THREE.Vector3(0, -1, 0);

/** Him, unposed. He has the joints of every other person in the game, so whatever moves them moves him too. */
export class AnchorMan {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<AnchorBone, THREE.Bone>;
  /** Where each joint is while he stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  private readonly meshes: THREE.SkinnedMesh[];
  private readonly fix = {} as Record<AnchorBone, THREE.Quaternion>;
  private readonly unfix = {} as Record<AnchorBone, THREE.Quaternion>;

  constructor(skin: AnchorSkin) {
    const { bones, at } = this, made = parts.body.data.bones as Record<AnchorBone, { at: number[]; tip: number[] }>;
    for (const b of ANCHOR_BONES) { at[b] = new THREE.Vector3(...made[b].at); at[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const j of ANCHOR_BONES) {
      const parent = HANGS[j], end = ENDS[j], b = (bones[j] = new THREE.Bone());
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); bones[parent].add(b); }
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    const skeleton = new THREE.Skeleton(ANCHOR_BONES.map((b) => bones[b]), ANCHOR_BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z)));
    this.root.add(bones.hips);
    this.meshes = IDS.map((id) => {
      const mesh = new THREE.SkinnedMesh(parts[id].shape, material(parts[id], id, skin));
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.root.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
      return mesh;
    });
    this.lose(false);
  }

/** With or without his head. */
  lose(head: boolean): void { this.meshes.forEach((m, i) => { m.visible = IDS[i] === 'body' || (IDS[i] === 'stump' ? head : !head && !anchorOwn()); }); }

  /** His hair by itself, around the middle of it. */
  static hair(skin: AnchorSkin): THREE.Group {
    const part = parts.hair, mesh = new THREE.Mesh(part.shape, material(part, 'hair', skin)), group = new THREE.Group();
    const [x, y, z] = anchorOwn()?.middle ?? [0, 1.75, 0.045]; mesh.position.set(-x, -y, -z); mesh.castShadow = true; group.add(mesh);
    return group;
  }

  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: AnchorBone, q: THREE.Quaternion): void {
    const parent = HANGS[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }

  /** How a part is turned in the world, as `turn` counts it: hanging limbs point down, everything faces +z. */
  way(j: AnchorBone, out: THREE.Quaternion): THREE.Quaternion { return this.bones[j].getWorldQuaternion(out).multiply(this.unfix[j]); }

  dispose(): void { for (const m of this.meshes) (m.material as THREE.Material).dispose(); this.meshes[0].skeleton.dispose(); }
}
