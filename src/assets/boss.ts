import * as THREE from 'three';
import { openText, openTexture } from './packs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeadId } from '../data/boss';

/**
 * The three headed alligator made by art/boss.py: a body with its necks, three heads and the stump a burst head leaves behind.
 * Like the other models it is not in the repository, and without it a plain one of boxes stands in.
 */
const pictures = import.meta.glob<string>('./models/boss_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/boss_*/*.json', { query: '?url&pack', import: 'default', eager: true });

/** The model's files are this many times smaller. */
const SCALE = 5;
type Point = readonly [number, number, number];
/** Where each neck leaves the body, bends twice, and carries its head. Metres, front feet at z = 0, facing +z. Same as in art/boss.py. */
export const NECKS: Record<HeadId, readonly [Point, Point, Point, Point]> = {
  top: [[4.3, 3.2, 0.6], [5.5, 5.4, 1.5], [5.9, 5.75, 3.4], [5.6, 3, 5]],
  middle: [[0, 3.5, 0.8], [0.1, 6, 1.7], [0.05, 6.4, 3.6], [0, 3.6, 5.2]],
  bottom: [[-4.3, 3.2, 0.6], [-5.5, 5.1, 1.6], [-5.9, 5.3, 3.5], [-5.6, 2.75, 5]],
};
/** Bone: its parent, where it turns, where it ends, how thick a stand-in is. The left side is farther up on the screen. */
const BONES = {
  hips: ['', [0, 3, -8], [0, 3, -15], 7], spine: ['hips', [0, 3.2, -5.5], [0, 3.2, -3], 7], chest: ['spine', [0, 3.2, -2.5], [0, 3.2, 0.4], 7],
  top1: ['chest', NECKS.top[0], NECKS.top[1], 2.2], top2: ['top1', NECKS.top[1], NECKS.top[2], 2], top3: ['top2', NECKS.top[2], NECKS.top[3], 1.9],
  middle1: ['chest', NECKS.middle[0], NECKS.middle[1], 2.2], middle2: ['middle1', NECKS.middle[1], NECKS.middle[2], 2], middle3: ['middle2', NECKS.middle[2], NECKS.middle[3], 1.9],
  bottom1: ['chest', NECKS.bottom[0], NECKS.bottom[1], 2.2], bottom2: ['bottom1', NECKS.bottom[1], NECKS.bottom[2], 2], bottom3: ['bottom2', NECKS.bottom[2], NECKS.bottom[3], 1.9],
  armL: ['chest', [4.1, 3.2, -0.7], [7, 3, -1.8], 1.8], foreL: ['armL', [7, 3, -1.8], [6.4, 0.85, -0.3], 1.5], handL: ['foreL', [6.4, 0.85, -0.3], [6.4, 0.2, 0.9], 1.2],
  armR: ['chest', [-4.1, 3.2, -0.7], [-7, 3, -1.8], 1.8], foreR: ['armR', [-7, 3, -1.8], [-6.4, 0.85, -0.3], 1.5], handR: ['foreR', [-6.4, 0.85, -0.3], [-6.4, 0.2, 0.9], 1.2],
} as const satisfies Record<string, readonly [string, Point, Point, number]>;
export type BossBone = keyof typeof BONES;
export const BOSS_BONES = Object.keys(BONES) as BossBone[];
export const bossParent = (b: BossBone) => (BONES[b][0] || null) as BossBone | null;
export const REST = Object.fromEntries(BOSS_BONES.map((b) => [b, new THREE.Vector3(...BONES[b][1])])) as Record<BossBone, THREE.Vector3>;
/** From where a bone turns to where it ends. */
export const ARROW = Object.fromEntries(BOSS_BONES.map((b) => [b, new THREE.Vector3(...BONES[b][2]).sub(REST[b])])) as Record<BossBone, THREE.Vector3>;

/** Joints of a head, from where it hangs on its neck. */
const HEAD = { head: ['', [0, 0.3, 0], [0, 0.55, 3.9], 1.7], jaw: ['head', [0, -0.05, 0.45], [0, -0.75, 3.7], 0.7], tongue: ['jaw', [0, -0.3, 1.3], [0, -0.5, 3.1], 0.3] } as const;
type HeadBone = keyof typeof HEAD;
const HEAD_BONES = Object.keys(HEAD) as HeadBone[];
const headAt = (b: HeadBone) => new THREE.Vector3(...HEAD[b][1]);
/** From the joint to the tip of the snout, and to the top of the skull. */
export const SNOUT = 4.7, CROWN = 1.5;

type PartId = 'body' | HeadId | 'stump';
const PARTS: readonly PartId[] = ['body', 'top', 'middle', 'bottom', 'stump'];
interface Part { shape: THREE.BufferGeometry; map: THREE.Texture | null; relief: THREE.Texture | null }
const parts = {} as Record<PartId, Part>;

export async function loadBoss(): Promise<void> { await Promise.all(PARTS.map(load)); }

async function load(id: PartId): Promise<void> {
  const text = shapes[`./models/boss_${id}/boss_${id}.json`];
  if (!text || parts[id]?.map) return;
  const data = JSON.parse(await openText(text)) as Record<string, string>;
  const raw = (key: string) => { const t = atob(data[key]), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(raw('position')).map((v) => v * SCALE), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(raw('joints')), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(raw('weights')), 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(raw('coat1')), (v) => (v / 255) ** 2), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw('index')), 1));
  const picture = async (name: string, color: boolean) => {
    const t = await openTexture(pictures[`./models/boss_${id}/${name}.webp`]);
    t.flipY = false; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, relief] = await Promise.all([picture('coat1', true), picture('relief', false)]);
  parts[id] = { shape: g, map, relief };
  if (id !== 'body' && id !== 'stump') delete cuts[id];
}

/** One box along each bone. */
function boxes(layout: Record<string, readonly [string, Point, Point, number]>, tone: number): THREE.BufferGeometry {
  const color = new THREE.Color(), ahead = new THREE.Vector3(0, 0, 1);
  return mergeGeometries(Object.entries(layout).map(([b, [, from, to, w]], i) => {
    const a = new THREE.Vector3(...from), e = new THREE.Vector3(...to), way = e.clone().sub(a), g = new THREE.BoxGeometry(b === 'chest' || b === 'hips' || b === 'spine' ? 11 : w, b === 'chest' || b === 'hips' || b === 'spine' ? 4 : w, way.length() + w * 0.4), n = g.getAttribute('position').count;
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ahead, way.normalize())).translate((a.x + e.x) / 2, (a.y + e.y) / 2, (a.z + e.z) / 2);
    color.set(b === 'tongue' || b === 'jaw' ? 0x5a1512 : tone).multiplyScalar(i % 2 ? 1 : 0.8);
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [color.r, color.g, color.b][k % 3]), 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : i)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : 1)), 4));
    return g;
  }));
}
function part(id: PartId): Part {
  return (parts[id] ??= { map: null, relief: null, shape: id === 'body' ? boxes(BONES, 0x2c3320) : id === 'stump' ? boxes({ head: ['', [0, 0, -0.2], [0, 0, 0.7], 1.6] }, 0x6a1410) : boxes(HEAD, 0x343a24) });
}

/** What the skin shows, for each head from top to bottom. On a head or stump only `x` counts. */
export interface Look { ice: THREE.Vector3; shock: THREE.Vector3; burn: THREE.Vector3; acid: THREE.Vector3; blood: THREE.Vector3 }
const look = (): Look => ({ ice: new THREE.Vector3(), shock: new THREE.Vector3(), burn: new THREE.Vector3(), acid: new THREE.Vector3(), blood: new THREE.Vector3() });

/** Wet, rotten hide. The blue channel of the relief is roughness. */
function hide({ map, relief }: Part, uniforms: Look, whole: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: relief ? 1 : 0.8, map, normalMap: relief, side: THREE.DoubleSide });
  m.normalScale.set(1.15, -1.15);
  m.onBeforeCompile = (s) => {
    for (const k of Object.keys(uniforms) as (keyof Look)[]) s.uniforms[k] = { value: uniforms[k] };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRest; uniform vec3 ice, shock, burn, acid, blood; float wet = 0.0; float cold = 0.0; vec3 glow = vec3(0.0);
        float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float lumps(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${whole ? 'vec3 neck = vec3(step(2.8, vRest.x), step(abs(vRest.x), 2.8), step(vRest.x, -2.8)) * smoothstep(1.0, 2.6, vRest.z); float torn3 = smoothstep(1.6, 5.4, vRest.z);' : 'vec3 neck = vec3(1.0, 0.0, 0.0); float torn3 = 1.0;'}
        float rough3 = lumps(vRest * 1.7) * 0.5 + lumps(vRest * 5.0) * 0.3 + lumps(vRest * 15.0) * 0.2; float light3 = dot(diffuseColor.rgb, vec3(0.33));
        cold = dot(ice, neck) * smoothstep(0.15, 0.5, dot(ice, neck) * 1.2 - rough3 * 0.45 + 0.2);
        wet = smoothstep(0.0, 0.14, dot(blood, neck) * torn3 * 0.8 - rough3);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.012, 0.0022, 0.0018), vec3(0.052, 0.0036, 0.0028), smoothstep(0.35, 0.6, rough3)) * (0.45 + light3 * 7.0), wet * 0.86);
        float char3 = dot(burn, neck);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), char3 * smoothstep(0.25, 0.6, rough3) * 0.9);
        glow += vec3(1.0, 0.22, 0.03) * char3 * smoothstep(0.6, 0.74, rough3) * 1.1;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.34, 0.46) * (0.35 + 0.7 * rough3 + light3 * 2.2), cold * 0.82);
        glow += vec3(0.25, 0.5, 1.0) * dot(shock, neck) * (0.12 + 0.6 * smoothstep(0.6, 0.75, rough3));
        ${whole
          ? 'glow += vec3(0.32, 0.5, 0.03) * dot(acid, neck) * smoothstep(1.4, 3.0, vRest.z) * smoothstep(0.4, 0.85, rough3) * 0.55;'
          : 'glow += vec3(0.5, 0.75, 0.06) * acid.x * smoothstep(2.0, 0.3, length((vRest - vec3(0.0, -0.1, 0.5)) * vec3(0.9, 1.6, 0.55))) * smoothstep(0.2, 0.8, rough3) * 0.8;'}
        if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.008, 0.006), 0.85);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n${relief ? 'roughnessFactor *= clamp(texture2D(normalMap, vNormalMapUv).b, 0.08, 1.0);' : ''}\nroughnessFactor = mix(mix(roughnessFactor, 0.2, wet * 0.55), 0.22, cold);`)
      .replace('#include <normal_fragment_maps>', relief ? 'vec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;\nnormal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));' : '')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;');
  };
  m.customProgramCacheKey = () => `boss${whole ? 1 : 0}${relief ? 1 : 0}`;
  return m;
}

/** Turned out and up, so they show from above. Each head but the middle one has one eye left. */
const EYE = [0.79, 1.15, 1.31] as const, BLIND: Record<HeadId, number> = { top: -1, middle: 0, bottom: 1 };
const ball = new THREE.SphereGeometry(0.215, 18, 14), slit = new THREE.SphereGeometry(0.1, 10, 10).scale(0.32, 1.35, 0.5);
const alive = new THREE.MeshStandardMaterial({ color: 0xc89a2c, roughness: 0.08, emissive: 0xe0560c, emissiveIntensity: 1.5 }), pupil = new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 0.1 }), milky = new THREE.MeshStandardMaterial({ color: 0x8d8a78, roughness: 0.2 });

/** A piece of a head that flies off when it bursts. `at` is its middle, measured like the head's corners. */
export interface Shard { mesh: THREE.Mesh; bone: HeadBone; at: THREE.Vector3 }

export interface HeadModel {
  /** At the joint. Turning it turns the head. */
  joint: THREE.Group;
  bones: Record<HeadBone, THREE.Bone>;
  mesh: THREE.SkinnedMesh;
  /** The skull with its eyes, all that goes when it bursts. */
  skull: THREE.Group;
  stump: THREE.Mesh;
  look: Look;
  stumpLook: Look;
}

const cuts: Partial<Record<HeadId, { shape: THREE.BufferGeometry; bone: HeadBone; at: THREE.Vector3 }[]>> = {};
/** Middles of the pieces: skull, snout and jaw each break in several places. */
const PIECES: readonly (readonly [HeadBone, number, number, number])[] = [
  ['head', 0.7, 0.9, 0.3], ['head', -0.7, 0.8, 0.5], ['head', 0.1, 1.2, 1.1], ['head', 0.8, 0.4, 1.5], ['head', -0.8, 0.5, 1.8], ['head', 0.3, 0.7, 2.6], ['head', -0.4, 0.5, 3.1], ['head', 0.2, 0.5, 4.1], ['head', 0, -0.3, -0.3],
  ['jaw', 0.8, -0.3, 0.8], ['jaw', -0.8, -0.3, 1.1], ['jaw', 0.4, -0.6, 2.3], ['jaw', -0.4, -0.7, 3.4],
];

/** The whole animal, unposed. */
export class Colossus {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<BossBone, THREE.Bone>;
  readonly heads = {} as Record<HeadId, HeadModel>;
  readonly look = look();
  readonly mesh: THREE.SkinnedMesh;
  private readonly materials: THREE.Material[] = [];

  constructor() {
    for (const b of BOSS_BONES) {
      const parent = bossParent(b), bone = (this.bones[b] = new THREE.Bone());
      bone.position.copy(REST[b]);
      if (parent) { bone.position.sub(REST[parent]); this.bones[parent].add(bone); }
    }
    this.mesh = this.skin(part('body'), this.look, true, BOSS_BONES.map((b) => this.bones[b]), BOSS_BONES.map((b) => REST[b]));
    this.mesh.add(this.bones.hips);
    this.root.add(this.mesh);
    // Cut up in advance, or the game would stop for a moment as a head bursts.
    for (const id of ['top', 'middle', 'bottom'] as const) { this.heads[id] = this.head(id); cuts[id] ??= shatter(part(id).shape); }
  }

  private head(id: HeadId): HeadModel {
    const joint = new THREE.Group(), skull = new THREE.Group(), bones = Object.fromEntries(HEAD_BONES.map((b) => [b, new THREE.Bone()])) as Record<HeadBone, THREE.Bone>, mine = look(), raw = look();
    for (const b of HEAD_BONES) { bones[b].position.copy(headAt(b)); const p = HEAD[b][0] as HeadBone | ''; if (p) { bones[b].position.sub(headAt(p)); bones[p].add(bones[b]); } }
    const mesh = this.skin(part(id), mine, false, HEAD_BONES.map((b) => bones[b]), HEAD_BONES.map(headAt));
    mesh.add(bones.head);
    skull.add(mesh);
    for (const m of [-1, 1]) {
      const eye = new THREE.Mesh(ball, m === BLIND[id] ? milky : alive);
      eye.position.set(EYE[0] * m, EYE[1], EYE[2]).sub(headAt('head'));
      if (m !== BLIND[id]) { const p = new THREE.Mesh(slit, pupil); p.position.set(0.13 * m, 0.13, 0.05); p.rotation.set(-0.7, 0, -0.75 * m); eye.add(p); }
      bones.head.add(eye);
    }
    const stumpPart = part('stump'), material = hide(stumpPart, raw, false), stump = new THREE.Mesh(stumpPart.shape, material);
    this.materials.push(material);
    stump.castShadow = stump.receiveShadow = true; stump.visible = false;
    stump.rotation.z = { top: 0.4, middle: 0, bottom: -0.5 }[id];
    joint.add(skull, stump);
    joint.position.copy(new THREE.Vector3(...NECKS[id][3])).sub(REST[`${id}3`]);
    this.bones[`${id}3`].add(joint);
    return { joint, bones, mesh, skull, stump, look: mine, stumpLook: raw };
  }

  private skin(p: Part, uniforms: Look, whole: boolean, bones: THREE.Bone[], at: THREE.Vector3[]): THREE.SkinnedMesh {
    const material = hide(p, uniforms, whole), mesh = new THREE.SkinnedMesh(p.shape, material);
    this.materials.push(material);
    mesh.castShadow = mesh.receiveShadow = true;
    // It fills the picture whenever it is there at all.
    mesh.frustumCulled = false;
    // The files name a bone or two more than there are, always with no weight.
    mesh.bind(new THREE.Skeleton(bones, at.map((v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z))), new THREE.Matrix4());
    return mesh;
  }

  /** Cuts a head into the pieces it bursts into. */
  shards(id: HeadId): Shard[] {
    return (cuts[id] ??= shatter(part(id).shape)).map(({ shape, bone, at }) => {
      const mesh = new THREE.Mesh(shape, this.heads[id].mesh.material);
      mesh.castShadow = true;
      return { mesh, bone, at: at.clone() };
    });
  }

  dispose(): void { this.materials.forEach((m) => m.dispose()); this.mesh.skeleton.dispose(); for (const h of Object.values(this.heads)) h.mesh.skeleton.dispose(); }
}

function shatter(g: THREE.BufferGeometry): { shape: THREE.BufferGeometry; bone: HeadBone; at: THREE.Vector3 }[] {
  const at = g.getAttribute('position'), joints = g.getAttribute('skinIndex'), index = g.getIndex()!, faces = PIECES.map(() => [] as number[]), middles = PIECES.map(() => new THREE.Vector3()), p = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], jaw = joints.getX(t[0]) > 0;
    p.set(0, 0, 0);
    for (const c of t) { p.x += at.getX(c) / 3; p.y += at.getY(c) / 3; p.z += at.getZ(c) / 3; }
    // Torn edges, not straight cuts.
    const rag = Math.sin(p.x * 9 + p.y * 7) * 0.13 + Math.sin(p.z * 11) * 0.1;
    let best = 0, least = Infinity;
    PIECES.forEach(([bone, x, y, z], k) => { const d = Math.hypot(p.x - x, p.y - y, p.z - z) + rag * (k % 2 ? 1 : -1) + ((bone === 'jaw') === jaw ? 0 : 99); if (d < least) { least = d; best = k; } });
    faces[best].push(...t); middles[best].add(p);
  }
  return PIECES.flatMap(([bone], k) => {
    if (!faces[k].length) return [];
    const middle = middles[k].multiplyScalar(3 / faces[k].length), shape = new THREE.BufferGeometry(), used = [...new Set(faces[k])], place = new Map(used.map((c, i) => [c, i]));
    for (const name of ['position', 'normal', 'uv', 'color']) {
      const from = g.getAttribute(name), out = new Float32Array(used.length * from.itemSize);
      used.forEach((c, i) => { for (let j = 0; j < from.itemSize; j++) out[i * from.itemSize + j] = from.getComponent(c, j) - (name === 'position' ? middle.getComponent(j) : 0); });
      shape.setAttribute(name, new THREE.BufferAttribute(out, from.itemSize));
    }
    shape.setIndex(faces[k].map((c) => place.get(c)!));
    return [{ shape, bone, at: middle }];
  });
}
