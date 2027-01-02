import * as THREE from 'three';
import { JOINTS, PARENT, TOWARD, type Joint, type Person } from './people';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * The Ringmaster and his hat, made by Brandon in Tripo3D and given bones by art/tripo_ring.py. The one of art/ringmaster.py still works in their place.
 * Like the other models they are not in the repository, and without them the fight goes on with boxes, see view/ringstage.ts.
 */
const pictures = import.meta.glob<string>('./models/ringmaster_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/ringmaster_*/*.json', { query: '?url&pack', import: 'default', eager: true });

type PartId = 'body' | 'hat';
const IDS: readonly PartId[] = ['body', 'hat'];
/** `jaw2`, `peepL` and `peepR` belong to the small face, `tail` and `skirt` to his coat. */
export type RingBone = Joint | 'clawL' | 'clawR' | 'jaw' | 'jaw2' | 'peepL' | 'peepR' | 'tailL' | 'tailR' | 'skirtL' | 'skirtR';
export const RING_BONES: readonly RingBone[] = [...JOINTS, 'clawL', 'clawR', 'jaw', 'jaw2', 'peepL', 'peepR', 'tailL', 'tailR', 'skirtL', 'skirtR'];
const HANGS = { ...PARENT, clawL: 'gripL', clawR: 'gripR', jaw: 'head', jaw2: 'head', peepL: 'head', peepR: 'head', tailL: 'hips', tailR: 'hips', skirtL: 'tailL', skirtR: 'tailR' } as Record<RingBone, RingBone | null>;
const ENDS = { ...TOWARD, gripL: 'clawL', gripR: 'clawR', clawL: 'tip.clawL', clawR: 'tip.clawR' } as Partial<Record<RingBone, string>>;

const parts = {} as Record<PartId, Part>;
const hasRingmaster = IDS.every((p) => `./models/ringmaster_${p}/ringmaster_${p}.json` in shapes);
export async function loadRingmaster(): Promise<void> {
  if (hasRingmaster) await Promise.all(IDS.map(async (id) => { parts[id] ??= await readPart(`./models/ringmaster_${id}/`, `ringmaster_${id}`, shapes, pictures, RING_BONES); }));
}
export const ringmasterReady = (): boolean => IDS.every((p) => parts[p]);

export interface RingSkin {
  ice: { value: number }; shock: { value: number }; burn: { value: number };
  /** 0 to 1: how much blood is on him. */
  blood: { value: number };
  /** 0 to 1: soot, and holes burnt into his coat. */
  scorch: { value: number };
}

function material({ map, relief }: Part, id: PartId, skin: RingSkin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map, normalMap: relief, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.normalScale.set(1.1, -1.1);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, blood, scorch; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * 7.0) * 0.5 + lumps(vRest * 19.0) * 0.3 + lumps(vRest * 53.0) * 0.2;
        ${id === 'body' ? `// Fire has been at the tails first, then at his sleeves and his back.
        float coat3 = smoothstep(1.55, 1.45, vRest.y) * (1.0 - smoothstep(0.02, 0.06, vRest.z) * smoothstep(0.10, 0.04, abs(vRest.x)));
        float eaten3 = scorch * (0.30 + 0.34 * smoothstep(0.95, 0.5, vRest.y) * step(vRest.z, -0.06) + 0.10 * smoothstep(0.2, 0.4, abs(vRest.x))) * coat3;
        float edge3 = eaten3 - rough3 * 0.95 + 0.12;
        if (vRest.z < -0.115 && vRest.y < 1.0 && edge3 > 0.10) discard;
        diffuseColor.rgb *= mix(1.0, 0.10, smoothstep(-0.10, 0.05, edge3) * step(0.001, scorch));
        diffuseColor.rgb *= mix(1.0, 0.45, scorch * smoothstep(0.5, 0.62, lumps(vRest * 9.0 + 4.0)));
        float soaked = smoothstep(0.0, 0.10, blood * 0.55 + smoothstep(-0.05, 0.08, vRest.z) * 0.08 * step(0.01, blood) - rough3) * smoothstep(1.86, 1.70, vRest.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.020, 0.0026, 0.0020), vec3(0.075, 0.0050, 0.0036), smoothstep(0.35, 0.6, rough3)) * (0.55 + dot(diffuseColor.rgb, vec3(0.8))), soaked * 0.8);
        wet3 = soaked * 0.40;` : ''}${AILS}
        if (!gl_FrontFacing) diffuseColor.rgb *= 0.35;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.16, wet3);')
      .replace('#include <normal_fragment_maps>', RELIEF)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `ringmaster-${id}`;
  return m;
}

let peep: THREE.MeshPhysicalMaterial | undefined;
/** An eye of the small face: bloodshot, wet, with a pale iris that looks along +z. */
function peeper(): THREE.Mesh {
  if (!peep) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
    g.fillStyle = '#d8cdb8'; g.fillRect(0, 0, 512, 256);
    let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Seen along +z the middle of the picture of a sphere is at a quarter of its width.
    const X = 128, Y = 128;
    for (let i = 0; i < 46; i++) { let a = r() * 6.3, x = X + Math.cos(a) * 92, y = Y + Math.sin(a) * 92; g.strokeStyle = `rgba(${130 + r() * 50},20,16,${0.35 + r() * 0.4})`; g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (X - x) * 0.10 + (r() - 0.5) * 9; y += (Y - y) * 0.10 + (r() - 0.5) * 9; g.lineTo(x, y); } g.stroke(); a = 0; }
    const iris = g.createRadialGradient(X, Y, 8, X, Y, 44); iris.addColorStop(0, '#d9d27a'); iris.addColorStop(0.55, '#7f9a86'); iris.addColorStop(0.9, '#39524e'); iris.addColorStop(1, 'rgba(30,40,40,0)');
    g.fillStyle = iris; g.beginPath(); g.arc(X, Y, 44, 0, 7); g.fill();
    g.globalAlpha = 0.35; g.strokeStyle = '#1c2a28'; for (let i = 0; i < 70; i++) { const a = (i / 70) * 6.283; g.beginPath(); g.moveTo(X + Math.cos(a) * 17, Y + Math.sin(a) * 17); g.lineTo(X + Math.cos(a + 0.05) * 41, Y + Math.sin(a + 0.05) * 41); g.stroke(); } g.globalAlpha = 1;
    g.fillStyle = '#050304'; g.beginPath(); g.arc(X, Y, 15, 0, 7); g.fill();
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    peep = new THREE.MeshPhysicalMaterial({ map, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
  }
  return new THREE.Mesh(new THREE.SphereGeometry(0.0075, 24, 16).rotateY(-Math.PI), peep);
}

const DOWN = new THREE.Vector3(0, -1, 0), AHEAD = new THREE.Vector3(0, 0, 1);
/** Whether he is the one from Tripo3D: his small face sits upright on his crown and has its own eyes. On the one of art/ringmaster.py it looks up, out of glass ones. */
export const ownRingmaster = (): boolean => !!(parts.body?.data as { own?: boolean } | undefined)?.own;
/** The way the small face looks, seen from his own. */
export const crownWay = (): THREE.Vector3 => (ownRingmaster() ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 0.93, 0.368).normalize());

/** Him, unposed. He has the joints of every other person in the game, so whatever moves them moves him too. */
export class RingMan {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<RingBone, THREE.Bone>;
  /** Where each joint is while he stands. */
  readonly at: Record<string, THREE.Vector3> = {};
  readonly mesh: THREE.SkinnedMesh;
  private readonly fix = {} as Record<RingBone, THREE.Quaternion>;
  private readonly unfix = {} as Record<RingBone, THREE.Quaternion>;

  constructor(skin: RingSkin) {
    const { bones, at } = this, made = parts.body.data.bones as Record<RingBone, { at: number[]; tip: number[] }>;
    for (const b of RING_BONES) { at[b] = new THREE.Vector3(...made[b].at); at[`tip.${b}`] = new THREE.Vector3(...made[b].tip); }
    for (const j of RING_BONES) {
      const parent = HANGS[j], end = ENDS[j], b = (bones[j] = new THREE.Bone());
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); bones[parent].add(b); }
      this.fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion();
      this.unfix[j] = this.fix[j].clone().invert();
    }
    this.root.add(bones.hips);
    this.mesh = new THREE.SkinnedMesh(parts.body.shape, material(parts.body, 'body', skin));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(RING_BONES.map((b) => bones[b]), RING_BONES.map((b) => new THREE.Matrix4().makeTranslation(-at[b].x, -at[b].y, -at[b].z))), new THREE.Matrix4());
    if (!ownRingmaster()) for (const b of ['peepL', 'peepR'] as const) { const eye = peeper(); eye.quaternion.setFromUnitVectors(AHEAD, crownWay()); bones[b].add(eye); }
  }

  /** His hat, the middle of its brim at the origin. */
  static hat(skin: RingSkin): THREE.Mesh {
    const m = new THREE.Mesh(parts.hat.shape, material(parts.hat, 'hat', skin)); m.castShadow = m.receiveShadow = true; return m;
  }
  /** For everything that knows how to pose a person. */
  get person(): Person { return this as unknown as Person; }
  /** Turns a joint, relative to the one it hangs from. */
  turn(j: RingBone, q: THREE.Quaternion): void {
    const parent = HANGS[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.fix[j]);
    if (parent) b.premultiply(this.unfix[parent]);
  }
  /** How a part is turned in the world, as `turn` counts it: hanging limbs point down, everything faces +z. */
  way(j: RingBone, out: THREE.Quaternion): THREE.Quaternion { return this.bones[j].getWorldQuaternion(out).multiply(this.unfix[j]); }
  dispose(): void { (this.mesh.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}
