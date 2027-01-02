import * as THREE from 'three';
import { openText, openTexture } from './packs';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeadId } from '../data/boss';

/**
 * The three headed alligator put together by art/tripo_boss.py from Brandon's models: a body, the trunk that makes its necks and its back
 * longer, three heads, the skin behind each (its ruff), and the torn end of a neck a burst head leaves behind.
 * Like the other models it is not in the repository, and without it a plain one of boxes stands in.
 */
const pictures = import.meta.glob<string>('./models/boss_*/*.webp', { query: '?url&pack', import: 'default', eager: true });
const shapes = import.meta.glob<string>('./models/boss_*/*.json', { query: '?url&pack', import: 'default', eager: true });

/** The model's files are this many times smaller. */
const SCALE = 5;
type Point = readonly [number, number, number];
/** Where each neck leaves the body, bends twice, and carries its head. Metres, front feet at z = 0, facing +z. Same as in art/tripo_boss.py. */
export const NECKS: Record<HeadId, readonly [Point, Point, Point, Point]> = {
  top: [[2.72, 5.62, -1.88], [4.5, 6.3, 0.5], [5.9, 5.5, 2.1], [5.6, 3.7, 3.5]],
  middle: [[0, 5.23, -1.74], [0.1, 7.1, 0.4], [0.05, 6.5, 2.2], [0, 4.2, 3.7]],
  bottom: [[-2.72, 5.62, -1.88], [-4.5, 6, 0.6], [-5.9, 5.1, 2.2], [-5.6, 3.45, 3.5]],
};
/** Bone: its parent, where it turns, where it ends, how thick a stand-in is. The left side is farther up on the screen. */
const BONES = {
  hips: ['', [0, 3.2, -12], [0, 3, -20], 7], spine: ['hips', [0, 3.5, -8], [0, 3.8, -5], 7], chest: ['spine', [0, 3.9, -4.4], [0, 4.6, -1.8], 7],
  top1: ['chest', NECKS.top[0], NECKS.top[1], 2.2], top2: ['top1', NECKS.top[1], NECKS.top[2], 2], top3: ['top2', NECKS.top[2], NECKS.top[3], 1.9],
  middle1: ['chest', NECKS.middle[0], NECKS.middle[1], 2.2], middle2: ['middle1', NECKS.middle[1], NECKS.middle[2], 2], middle3: ['middle2', NECKS.middle[2], NECKS.middle[3], 1.9],
  bottom1: ['chest', NECKS.bottom[0], NECKS.bottom[1], 2.2], bottom2: ['bottom1', NECKS.bottom[1], NECKS.bottom[2], 2], bottom3: ['bottom2', NECKS.bottom[2], NECKS.bottom[3], 1.9],
  armL: ['chest', [5.12, 4.03, -3.37], [7.52, 3.92, -3.06], 1.8], foreL: ['armL', [7.52, 3.92, -3.06], [6.4, 1.4, -0.9], 1.5], handL: ['foreL', [6.4, 1.4, -0.9], [6.4, 0.2, 1.1], 1.2],
  armR: ['chest', [-5.12, 4.03, -3.37], [-7.52, 3.92, -3.06], 1.8], foreR: ['armR', [-7.52, 3.92, -3.06], [-6.4, 1.4, -0.9], 1.5], handR: ['foreR', [-6.4, 1.4, -0.9], [-6.4, 0.2, 1.1], 1.2],
  // The end of each neck. It goes wherever the head hangs, so that a neck that stretches has no gap.
  top4: ['top3', NECKS.top[3], [5.5, 3.2, 3.9], 1], middle4: ['middle3', NECKS.middle[3], [0, 3.7, 4.1], 1], bottom4: ['bottom3', NECKS.bottom[3], [-5.5, 3, 3.9], 1],
} as const satisfies Record<string, readonly [string, Point, Point, number]>;
export type BossBone = keyof typeof BONES;
export const BOSS_BONES = Object.keys(BONES) as BossBone[];
export const bossParent = (b: BossBone) => (BONES[b][0] || null) as BossBone | null;
export const REST = Object.fromEntries(BOSS_BONES.map((b) => [b, new THREE.Vector3(...BONES[b][1])])) as Record<BossBone, THREE.Vector3>;
/** From where a bone turns to where it ends. */
export const ARROW = Object.fromEntries(BOSS_BONES.map((b) => [b, new THREE.Vector3(...BONES[b][2]).sub(REST[b])])) as Record<BossBone, THREE.Vector3>;

/** Joints of a head, from where it hangs on its neck. The nape stays with the neck. */
const HEAD = { head: ['', [0, -0.1, 0.4], [0, 0.1, 5], 1.7], jaw: ['head', [0, -0.27, 2.7], [0, -1.1, 5.8], 0.7], tongue: ['jaw', [0, -0.6, 3.4], [0, -0.9, 5.2], 0.3], nape: ['', [0, 0, 0], [0, -0.2, 1], 1.1] } as const;
type HeadBone = keyof typeof HEAD;
const HEAD_BONES = Object.keys(HEAD) as HeadBone[];
export const headAt = (b: HeadBone) => new THREE.Vector3(...HEAD[b][1]);
/** From the joint to the tip of the snout, and to the top of the skull. */
export const SNOUT = 5.9, CROWN = 1.1;
/** How far the jaws stand open in the files. */
export const AGAPE = 0.4;

type PartId = 'body' | 'trunk' | HeadId | `ruff_${HeadId}` | `stump_${HeadId}`;
const HEAD_IDS = ['top', 'middle', 'bottom'] as const;
const PARTS: readonly PartId[] = ['body', 'trunk', ...HEAD_IDS, ...HEAD_IDS.map((h) => `ruff_${h}` as const), ...HEAD_IDS.map((h) => `stump_${h}` as const)];
/** Whose pictures a part wears. */
const wears = (id: PartId) => (id.startsWith('ruff') ? 'trunk' : id.startsWith('stump') ? 'stump' : id);
interface Part { shape: THREE.BufferGeometry; map: THREE.Texture | null; relief: THREE.Texture | null }
const parts = {} as Record<PartId, Part>;

const read = new Map<string, Promise<THREE.Texture>>();
export async function loadBoss(): Promise<void> { await Promise.all(PARTS.map(load)); }

async function load(id: PartId): Promise<void> {
  const text = shapes[`./models/boss_${id}/boss_${id}.json`];
  if (!text || !pictures[`./models/boss_${wears(id)}/coat1.webp`] || parts[id]?.map) return;
  const data = JSON.parse(await openText(text)) as Record<string, string>;
  const raw = (key: string) => { const t = atob(data[key]), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(raw('position')).map((v) => v * SCALE), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(raw('normal')), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(raw('uv')), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(raw('joints')), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(raw('weights')), 4, true));
  g.setIndex(new THREE.BufferAttribute(data.wide ? new Uint32Array(raw('index')) : new Uint16Array(raw('index')), 1));
  const picture = (name: string, color: boolean) => { const path = `./models/boss_${wears(id)}/${name}.webp`; if (!read.has(path)) read.set(path, open(path, color)); return read.get(path)!; };
  const open = async (path: string, color: boolean) => {
    const t = await openTexture(pictures[path]);
    t.flipY = false; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, relief] = await Promise.all([picture('coat1', true), picture('relief', false)]);
  parts[id] = { shape: g, map, relief };
  if (id in cuts) delete cuts[id as HeadId];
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
  const none = id === 'trunk' || id.startsWith('ruff');
  return (parts[id] ??= { map: null, relief: null, shape: id === 'body' ? boxes(BONES, 0x2c3320) : none ? new THREE.BufferGeometry() : id.startsWith('stump') ? boxes({ head: ['', [0, 0, -0.2], [0, 0, 0.7], 1.6] }, 0x6a1410) : boxes(HEAD, 0x343a24) });
}

/** What the skin shows, for each head from top to bottom. On a head or stump only `x` counts. */
export interface Look { ice: THREE.Vector3; shock: THREE.Vector3; burn: THREE.Vector3; acid: THREE.Vector3; blood: THREE.Vector3 }
const look = (): Look => ({ ice: new THREE.Vector3(), shock: new THREE.Vector3(), burn: new THREE.Vector3(), acid: new THREE.Vector3(), blood: new THREE.Vector3() });

/** Wet, rotten hide. The blue channel of the relief is roughness. */
function hide({ map, relief }: Part, uniforms: Look, whole: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !map, roughness: relief ? 1 : 0.8, map, normalMap: relief, side: THREE.DoubleSide });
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
        ${whole ? 'vec3 neck = vec3(step(1.9, vRest.x), step(abs(vRest.x), 1.9), step(vRest.x, -1.9)) * smoothstep(-0.8, 1.2, vRest.z) * smoothstep(2.0, 2.4, vRest.y); float torn3 = smoothstep(-0.4, 3.4, vRest.z);' : 'vec3 neck = vec3(1.0, 0.0, 0.0); float torn3 = 1.0;'}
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
          ? 'glow += vec3(0.32, 0.5, 0.03) * dot(acid, neck) * smoothstep(-0.4, 1.4, vRest.z) * smoothstep(0.4, 0.85, rough3) * 0.55;'
          : 'glow += vec3(0.5, 0.75, 0.06) * acid.x * smoothstep(2.0, 0.3, length((vRest - vec3(0.0, -0.3, 2.6)) * vec3(0.9, 1.6, 0.55))) * smoothstep(0.2, 0.8, rough3) * 0.8;'}
        if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.008, 0.006), 0.85);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n${relief ? 'roughnessFactor *= clamp(texture2D(normalMap, vNormalMapUv).b, 0.08, 1.0);' : ''}\nroughnessFactor = mix(mix(roughnessFactor, 0.2, wet * 0.55), 0.22, cold);`)
      .replace('#include <normal_fragment_maps>', relief ? 'vec2 tip = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;\nnormal = normalize(tbn * vec3(tip, sqrt(max(0.05, 1.0 - dot(tip, tip)))));' : '')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow;');
  };
  m.customProgramCacheKey = () => `boss${whole ? 1 : 0}${relief ? 1 : 0}`;
  return m;
}

/** A piece of a head that flies off when it bursts. `at` is its middle, measured like the head's corners. */
export interface Shard { mesh: THREE.Mesh; bone: HeadBone; at: THREE.Vector3 }

export interface HeadModel {
  /** At the joint. Turning it turns the head. */
  joint: THREE.Group;
  bones: Record<HeadBone, THREE.Bone>;
  mesh: THREE.SkinnedMesh;
  /** The skull with its eyes, all that goes when it bursts. */
  skull: THREE.Group;
  /** Hangs on the end of the neck, and points the way the neck does. */
  stump: THREE.Mesh;
  look: Look;
  stumpLook: Look;
}

const cuts: Partial<Record<HeadId, { shape: THREE.BufferGeometry; bone: HeadBone; at: THREE.Vector3 }[]>> = {};
/** Middles of the pieces: skull, snout and jaw each break in several places. */
const PIECES: readonly (readonly [HeadBone, number, number, number])[] = [
  ['head', 0.9, 0.3, 1.8], ['head', -0.9, 0.2, 2], ['head', 0.1, 0.8, 2.2], ['head', 0.8, 0.3, 3], ['head', -0.8, 0.4, 3.3], ['head', 0.3, 0.5, 4.1], ['head', -0.4, 0.3, 4.7], ['head', 0.2, 0.2, 5.6], ['head', 0, -0.9, 1.7],
  ['jaw', 0.8, -0.9, 2.8], ['jaw', -0.8, -0.9, 3.1], ['jaw', 0.4, -1.1, 4.2], ['jaw', -0.4, -1.1, 5.3],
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
    const trunk = this.skin(part('trunk'), this.look, true, [], [], this.mesh);
    this.root.add(this.mesh, trunk);
    // Cut up in advance, or the game would stop for a moment as a head bursts.
    for (const id of HEAD_IDS) { this.heads[id] = this.head(id); cuts[id] ??= shatter(part(id).shape); }
  }

  private head(id: HeadId): HeadModel {
    const joint = new THREE.Group(), skull = new THREE.Group(), bones = Object.fromEntries(HEAD_BONES.map((b) => [b, new THREE.Bone()])) as Record<HeadBone, THREE.Bone>, mine = look(), raw = look();
    for (const b of HEAD_BONES) { bones[b].position.copy(headAt(b)); const p = HEAD[b][0] as HeadBone | ''; if (p) { bones[b].position.sub(headAt(p)); bones[p].add(bones[b]); } }
    const mesh = this.skin(part(id), mine, false, HEAD_BONES.map((b) => bones[b]), HEAD_BONES.map(headAt));
    mesh.add(bones.head);
    mesh.add(bones.nape);
    skull.add(mesh, this.skin(part(`ruff_${id}`), mine, false, [], [], mesh));
    const stumpPart = part(`stump_${id}`), material = hide(stumpPart, raw, false), stump = new THREE.Mesh(stumpPart.shape, material);
    this.materials.push(material);
    stump.castShadow = stump.receiveShadow = true; stump.visible = false;
    joint.add(skull);
    joint.position.copy(ARROW[`${id}3`]);
    this.bones[`${id}4`].add(stump);
    this.bones[`${id}3`].add(joint);
    return { joint, bones, mesh, skull, stump, look: mine, stumpLook: raw };
  }

  /** A part over its bones, or over those of `like`. */
  private skin(p: Part, uniforms: Look, whole: boolean, bones: THREE.Bone[], at: THREE.Vector3[], like?: THREE.SkinnedMesh): THREE.SkinnedMesh {
    const material = hide(p, uniforms, whole), mesh = new THREE.SkinnedMesh(p.shape, material);
    this.materials.push(material);
    mesh.castShadow = mesh.receiveShadow = true;
    // It fills the picture whenever it is there at all.
    mesh.frustumCulled = false;
    mesh.bind(like?.skeleton ?? new THREE.Skeleton(bones, at.map((v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, -v.z))), new THREE.Matrix4());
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
      if (!g.hasAttribute(name)) continue;
      const from = g.getAttribute(name), out = new Float32Array(used.length * from.itemSize);
      used.forEach((c, i) => { for (let j = 0; j < from.itemSize; j++) out[i * from.itemSize + j] = from.getComponent(c, j) - (name === 'position' ? middle.getComponent(j) : 0); });
      shape.setAttribute(name, new THREE.BufferAttribute(out, from.itemSize));
    }
    shape.setIndex(faces[k].map((c) => place.get(c)!));
    return [{ shape, bone, at: middle }];
  });
}
