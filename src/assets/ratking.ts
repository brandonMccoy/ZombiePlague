import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { joints, parentIn, type RatBone } from './beast';
import { AILS, MOON, NOISE, readPart, RELIEF, type Part } from './sculpt';

/**
 * What the Rat King is made of: a herd of rats that are drawn in one go, the lump of flesh they grow out of, and cables of knotted tails.
 * Made by art/ratking.py and art/rat.py. Like the other models they are not in the repository, and without them plain ones stand in.
 */
const pictures = import.meta.glob<string>('./models/{ratling,ratking_core,ratking_tail}/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/{ratling,ratking_core,ratking_tail}/*.json', { query: '?url&pack', import: 'default', eager: true });

export const RAT_AT = joints('rat');
export const RAT_BONES = Object.keys(RAT_AT) as RatBone[];
const PARENT = RAT_BONES.map((b) => { const p = parentIn('rat', b); return p ? RAT_BONES.indexOf(p) : -1; });
const REST = RAT_BONES.map((b, i) => (PARENT[i] < 0 ? RAT_AT[b].clone() : RAT_AT[b].clone().sub(RAT_AT[RAT_BONES[PARENT[i]]])));
/** Bones of the lump lie one above the other: this is the height of each in a ball of radius 1. */
export const RINGS = [-0.8, -0.4, 0, 0.4, 0.8] as const;
export const LINKS = 16, CABLE = 3;
const RING_NAMES = RINGS.map((_, i) => `k${i}`), LINK_NAMES = Array.from({ length: LINKS }, (_, i) => `t${i}`);

type PartId = 'ratling' | 'ratking_core' | 'ratking_tail';
const parts: Partial<Record<PartId, Part>> = {};
export async function loadRatKing(): Promise<void> {
  await Promise.all(([['ratling', RAT_BONES], ['ratking_core', RING_NAMES], ['ratking_tail', LINK_NAMES]] as const).map(async ([id, bones]) => {
    if (!parts[id] && `./models/${id}/${id}.json` in shapes) parts[id] = await readPart(`./models/${id}/`, id, shapes, pictures, bones);
  }));
}

export interface RatSkin { ice: { value: number }; shock: { value: number }; burn: { value: number }; /** 0 to 1, just after it was hit. */ hurt: { value: number } }
export const ratSkin = (): RatSkin => ({ ice: { value: 0 }, shock: { value: 0 }, burn: { value: 0 }, hurt: { value: 0 } });

/** The same skeleton for every rat of the herd, one row of the picture `herd` for each: three numbers to a bone, as rows of a matrix. */
const HERD = /* glsl */ `
  attribute vec4 skinIndex; attribute vec4 skinWeight; uniform highp sampler2D herd;
  mat4 boneOf(float i) { int k = int(i + 0.5) * 3; vec4 a = texelFetch(herd, ivec2(k, gl_InstanceID), 0), b = texelFetch(herd, ivec2(k + 1, gl_InstanceID), 0), c = texelFetch(herd, ivec2(k + 2, gl_InstanceID), 0);
    return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0); }
  mat4 herdMatrix() { return boneOf(skinIndex.x) * skinWeight.x + boneOf(skinIndex.y) * skinWeight.y + boneOf(skinIndex.z) * skinWeight.z + boneOf(skinIndex.w) * skinWeight.w; }`;
const inHerd = (shader: string) => shader.replace('#include <common>', `#include <common>${HERD}`).replace('#include <skinbase_vertex>', 'mat4 herd4 = herdMatrix();')
  .replace('#include <skinnormal_vertex>', 'objectNormal = mat3(herd4) * objectNormal;').replace('#include <skinning_vertex>', 'transformed = (herd4 * vec4(transformed, 1.0)).xyz;');

function hide(part: Part | undefined, skin: RatSkin, scale: number, key: string, herd?: { value: THREE.Texture }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: part?.map ?? null, normalMap: part?.relief ?? null, alphaTest: part ? 0.4 : 0, side: herd ? THREE.DoubleSide : THREE.FrontSide });
  m.normalScale.set(1.25, -1.25);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, skin, herd ? { herd } : {});
    s.vertexShader = (herd ? inHerd(s.vertexShader) : s.vertexShader).replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform float ice, shock, burn, hurt; float wet3 = 0.0; vec3 glow3 = vec3(0.0);${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rough3 = lumps(vRest * ${scale.toFixed(1)}) * 0.5 + lumps(vRest * ${(scale * 2.8).toFixed(1)}) * 0.3 + lumps(vRest * ${(scale * 8).toFixed(1)}) * 0.2;
        wet3 = 0.45; diffuseColor.rgb += vec3(0.10, 0.006, 0.004) * hurt;${AILS}`);
    if (part) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness * pow(clamp(texture2D(normalMap, vNormalMapUv).b, 0.05, 1.0), 0.5), 0.2, wet3);').replace('#include <normal_fragment_maps>', RELIEF);
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow3;${MOON}`);
  };
  m.customProgramCacheKey = () => `ratking-${key}-${part ? 1 : 0}`;
  return m;
}

/** A stand-in with everything on the bone that is nearest. */
function plain(g: THREE.BufferGeometry, color: number, bone: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const at = g.getAttribute('position'), n = at.count, c = new THREE.Color(color);
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : bone(at.getX(i >> 2), at.getY(i >> 2), at.getZ(i >> 2)))), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  return g;
}
const boxRat = () => mergeGeometries((['hips', 'spine', 'chest', 'head', 'tail2', 'tail4'] as const).map((b) => {
  const p = RAT_AT[b], thin = b.startsWith('tail');
  return plain(new THREE.BoxGeometry(thin ? 0.04 : 0.17, thin ? 0.04 : 0.17, thin ? 0.3 : 0.24).translate(p.x, p.y, p.z), thin ? 0x6a4038 : 0x2a221a, () => RAT_BONES.indexOf(b));
}));

const TURNS = RAT_BONES.length;
/** How one rat holds itself: turns of its bones, in the order of RAT_BONES, as x, y and z. */
export type RatTurns = Float32Array;
export const ratTurns = (): RatTurns => new Float32Array(TURNS * 3);

/** Any number of rats for the price of two draws. Each is placed by a matrix of its own and bent by its own turns. */
export class Herd {
  readonly root = new THREE.Group();
  private readonly data: Float32Array;
  private readonly texture: THREE.DataTexture;
  private readonly meshes: THREE.InstancedMesh[];
  private readonly shadow: THREE.MeshDepthMaterial;
  private readonly own: THREE.Material[];
  private readonly world = RAT_BONES.map(() => new THREE.Matrix4());
  private readonly turn = new THREE.Euler();
  private readonly local = new THREE.Matrix4();

  constructor(readonly count: number, skin: RatSkin) {
    this.data = new Float32Array(TURNS * 3 * 4 * count);
    this.texture = new THREE.DataTexture(this.data, TURNS * 3, count, THREE.RGBAFormat, THREE.FloatType);
    const herd = { value: this.texture as THREE.Texture }, body = parts.ratling?.shape ?? boxRat(), head = RAT_BONES.indexOf('head');
    const eyes = plain(mergeGeometries([-1, 1].map((m) => new THREE.SphereGeometry(0.0125, 6, 5).translate(m * 0.0385, 0.2485, 0.4545))), 0xffffff, () => head);
    const look = new THREE.MeshStandardMaterial({ color: 0x140404, roughness: 0.06, emissive: 0xd02a10, emissiveIntensity: 1.5 });
    look.onBeforeCompile = (s) => { s.uniforms.herd = herd; s.vertexShader = inHerd(s.vertexShader); };
    look.customProgramCacheKey = () => 'ratking-eyes';
    this.shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    this.shadow.onBeforeCompile = (s) => { s.uniforms.herd = herd; s.vertexShader = inHerd(s.vertexShader); };
    this.shadow.customProgramCacheKey = () => 'ratking-shadow';
    this.own = [hide(parts.ratling, skin, 22, 'rat', herd), look];
    const one = new THREE.Matrix4();
    this.meshes = [body, eyes].map((g, i) => {
      const m = new THREE.InstancedMesh(g, this.own[i], count);
      for (let k = 0; k < count; k++) m.setMatrixAt(k, one);
      m.frustumCulled = false; m.receiveShadow = m.castShadow = i === 0; m.customDepthMaterial = this.shadow;
      this.root.add(m);
      return m;
    });
  }

  tint(i: number, color: THREE.Color): void { this.meshes[0].setColorAt(i, color); }
  hide(i: number): void { const row = TURNS * 12; if (this.data[i * row + 11] !== -999) { this.data.fill(0, i * row, (i + 1) * row); this.data[i * row + 11] = -999; } }

  set(i: number, at: THREE.Matrix4, turns: RatTurns): void {
    const { world, local, turn, data } = this;
    for (let b = 0, o = i * TURNS * 12; b < TURNS; b++) {
      const w = world[b], p = REST[b], x = turns[b * 3], y = turns[b * 3 + 1], z = turns[b * 3 + 2];
      local.makeRotationFromEuler(turn.set(x, y, z)).setPosition(p.x, p.y, p.z);
      w.multiplyMatrices(PARENT[b] < 0 ? at : world[PARENT[b]], local);
      // Less where the joint is on a standing rat.
      const e = w.elements, r = RAT_AT[RAT_BONES[b]];
      for (let row = 0; row < 3; row++) {
        const a = e[row], c = e[row + 4], d = e[row + 8];
        data[o++] = a; data[o++] = c; data[o++] = d; data[o++] = e[row + 12] - a * r.x - c * r.y - d * r.z;
      }
    }
  }

  done(): void { this.texture.needsUpdate = true; }
  /** Where the mouth of the rat that was placed last is. */
  mouth(out: THREE.Vector3): THREE.Vector3 { return out.set(0, -0.06, 0.2).applyMatrix4(this.world[RAT_BONES.indexOf('head')]); }
  dispose(): void { for (const m of this.meshes) m.dispose(); for (const m of this.own) m.dispose(); this.shadow.dispose(); this.texture.dispose(); }
}

function skinned(id: 'ratking_core' | 'ratking_tail', skin: RatSkin, inverse: THREE.Matrix4[]): { mesh: THREE.SkinnedMesh; bones: THREE.Bone[] } {
  const core = id === 'ratking_core', bones = inverse.map(() => new THREE.Bone());
  const shape = parts[id]?.shape ?? (core ? plain(new THREE.SphereGeometry(1, 18, 14), 0x3a1512, (_, y) => Math.max(0, Math.min(4, Math.round((y + 0.8) / 0.4))))
    : plain(new THREE.CylinderGeometry(0.05, 0.14, CABLE, 7, LINKS).rotateX(Math.PI / 2).translate(0, 0, CABLE / 2), 0x6a4038, (_x, _y, z) => Math.min(LINKS - 1, Math.floor((z / CABLE) * LINKS))));
  const mesh = new THREE.SkinnedMesh(shape, hide(parts[id], skin, core ? 3 : 8, id));
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(...bones);
  mesh.bind(new THREE.Skeleton(bones, inverse), new THREE.Matrix4());
  return { mesh, bones };
}
/** The lump. Its bones are loose, each placed in the space of the mesh. */
export const makeCore = (skin: RatSkin) => skinned('ratking_core', skin, RINGS.map((y) => new THREE.Matrix4().makeTranslation(0, -y, 0)));
/** A cable of tails, on a row of loose bones. */
export const makeCable = (skin: RatSkin) => skinned('ratking_tail', skin, LINK_NAMES.map((_, k) => new THREE.Matrix4().makeTranslation(0, 0, (-k * CABLE) / LINKS)));
