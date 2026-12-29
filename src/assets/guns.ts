import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponId } from '../data/weapons';
import { pictureOf } from './helicopter';
import { open } from './packs';

/**
 * The guns, after real ones: a Beretta 92FS made by art/pistol.py, and a Remington 870, an MP5, a SCAR 20S, an M134 and a gas torch made by
 * art/guns.py. Like the other models they are not in the repository, and older ones stand in for any that is missing.
 */
const files = import.meta.glob<string>(['./models/pistol/*', './models/gun-*/*'], { query: '?url&pack', import: 'default', eager: true });
const folder = (id: WeaponId) => (id === 'pistol' ? './models/pistol' : `./models/gun-${id}`);

/** Metres from the grip to the end of the barrel and up to its middle, as the scripts print them, and up to the line the minigun's barrels turn about. */
export const GUN_ENDS: Record<WeaponId, { muzzle: number; up: number }> = {
  pistol: { muzzle: 0.2158, up: 0.034 }, shotgun: { muzzle: 0.7282, up: 0.0456 }, smg: { muzzle: 0.4367, up: 0.1014 }, rifle: { muzzle: 0.7681, up: 0.1029 },
  minigun: { muzzle: 0.8786, up: 0.0207 }, flamethrower: { muzzle: 0.5144, up: 0.0893 }, chainsaw: { muzzle: 0.92, up: 0.012 },
};

/**
 * What slides back at a shot: how far in metres, when it starts and how long it takes, in seconds. The pistol's slide, the bolt of the SMG and
 * the bolt and handle of the rifle go by themselves. The shotgun's pump waits for the left hand.
 */
export const ACTION: Partial<Record<WeaponId, { travel: number; wait: number; lasts: number }>> = {
  pistol: { travel: 0.045, wait: 0, lasts: 0.1 }, smg: { travel: 0.045, wait: 0, lasts: 0.07 }, rifle: { travel: 0.078, wait: 0, lasts: 0.1 }, shotgun: { travel: 0.058, wait: 0.16, lasts: 0.36 },
};
/** Metres the action is back, so many seconds after a shot. `gap` is the time to the next shot, and an `empty` pistol stays open. */
export function actionAt(id: WeaponId, since: number, gap: number, empty = false): number {
  const a = ACTION[id];
  if (!a) return 0;
  // Whoever shoots faster works it faster.
  const hurry = Math.min(1, (gap * 0.9) / (a.wait + a.lasts)), t = (since / hurry - a.wait) / a.lasts;
  if (empty && id === 'pistol' && t > 0.4) return a.travel;
  return t <= 0 || t >= 1 ? 0 : a.travel * Math.sin(Math.PI * t ** 0.75) ** 0.8;
}

/** Seconds from a shot until the empty case flies out: when the action is on its way back. */
export function ejectsAfter(id: WeaponId, gap: number): number {
  const a = ACTION[id];
  return a ? (a.wait + a.lasts * 0.35) * Math.min(1, (gap * 0.9) / (a.wait + a.lasts)) : 0;
}

/** The magazine of the pistol: which way it slides in, and its foot, the part of the gun below this height and in front of the lanyard ring. */
export const MAGAZINE = { up: new THREE.Vector3(0, 0.9907, 0.136), foot: { below: -0.1105, ahead: -0.036 }, at: new THREE.Vector3(0, -0.112, -0.006), long: 0.125 };
export interface Magazine { /** What shows of it in the gun. */ foot: THREE.Object3D; /** One in the hand, drawn where it would be in the gun. */ spare: THREE.Object3D }

/** Takes the foot of the magazine out of the gun's shape, so that it can go. Both keep the same corners. */
function unload(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), from = g.index!, rest: number[] = [], foot: number[] = [];
  for (let i = 0; i < from.count; i += 3) {
    const c = [from.getX(i), from.getX(i + 1), from.getX(i + 2)], is = c.every((k) => p.getY(k) < MAGAZINE.foot.below && p.getZ(k) > MAGAZINE.foot.ahead);
    (is ? foot : rest).push(...c);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(foot); g.setIndex(rest);
  return out;
}

/** A whole magazine, standing at its foot with a round on top. */
function wholeMagazine(foot: THREE.BufferGeometry, material: THREE.Material): THREE.Group {
  const root = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.38, metalness: 0.9 }), brass = new THREE.MeshStandardMaterial({ color: 0xc89a48, roughness: 0.3, metalness: 0.9 }), copper = new THREE.MeshStandardMaterial({ color: 0xb8683a, roughness: 0.35, metalness: 0.9 });
  const { at, up, long } = MAGAZINE, stick = new THREE.Group();
  stick.position.copy(at); stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, on: THREE.Object3D = stick) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; on.add(o); return o; };
  add(new THREE.BoxGeometry(0.0235, long, 0.034), steel, 0, long / 2, 0);
  add(new THREE.CylinderGeometry(0.0062, 0.0062, 0.023, 12).rotateX(Math.PI / 2), brass, 0, long + 0.002, -0.004);
  add(new THREE.CylinderGeometry(0.0022, 0.006, 0.012, 12).rotateX(Math.PI / 2), copper, 0, long + 0.002, 0.0135);
  root.add(stick); add(foot, material, 0, 0, 0, root);
  return root;
}

/** The magazines of the long guns are loose pieces of the model: the space they lie in, their middle, and the way they go in. */
export const MAGAZINES = {
  rifle: { from: [-0.018, -0.075, 0.095], to: [0.018, 0.05, 0.2], middle: new THREE.Vector3(0, -0.012, 0.148), way: new THREE.Vector3(0, 1, 0), size: [0.026, 0.103, 0.086] },
  smg: { from: [-0.018, -0.14, 0.13], to: [0.018, 0.06, 0.24], middle: new THREE.Vector3(0, -0.04, 0.18), way: new THREE.Vector3(0, 0.985, -0.17), size: [0.026, 0.18, 0.05] },
} as const;

/** Takes the pieces that lie wholly in the space of the magazine out of a gun's shape. */
function looseMagazine(g: THREE.BufferGeometry, { from, to }: (typeof MAGAZINES)[keyof typeof MAGAZINES]): THREE.BufferGeometry {
  const p = g.getAttribute('position'), index = g.index!, first = new Map<string, number>(), root: number[] = [];
  const find = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 2e4)).join(); root[i] = first.get(key) ?? i; if (root[i] === i) first.set(key, i); }
  for (let i = 0; i < index.count; i += 3) { const a = find(index.getX(i)); root[find(index.getX(i + 1))] = a; root[find(index.getX(i + 2))] = a; }
  const out = new Set<number>();
  for (let i = 0; i < p.count; i++) if ([p.getX(i), p.getY(i), p.getZ(i)].some((v, a) => v < from[a] || v > to[a])) out.add(find(i));
  const rest: number[] = [], own: number[] = [];
  for (let i = 0; i < index.count; i++) (out.has(find(index.getX(i))) ? rest : own).push(index.getX(i));
  const made = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) made.setAttribute(name, a);
  made.setIndex(own); g.setIndex(rest);
  return made;
}

/** A shell on its way into the shotgun from below, drawn where it lies when it is in. */
function shell(): THREE.Group {
  const root = new THREE.Group(), at = new THREE.Group(); root.add(at);
  at.position.set(0, -0.012, 0.185); at.rotation.x = -0.3;
  const add = (r: number, long: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, long, 16).rotateX(Math.PI / 2), m); o.position.z = z; o.castShadow = true; at.add(o); };
  add(0.0101, 0.05, 0.008, new THREE.MeshStandardMaterial({ color: 0x8e1712, roughness: 0.45 }));
  add(0.0106, 0.016, -0.025, new THREE.MeshStandardMaterial({ color: 0xc89a48, roughness: 0.3, metalness: 0.9 }));
  return root;
}

interface Gun { foot?: THREE.BufferGeometry; body: THREE.BufferGeometry; barrels?: THREE.BufferGeometry; action?: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }
const guns = new Map<WeaponId, Gun>();

export async function loadGuns(): Promise<void> {
  await Promise.all((Object.keys(GUN_ENDS) as WeaponId[]).map(async (id) => {
    const at = folder(id), model = files[`${at}/${id === 'pistol' ? 'pistol' : 'gun'}.glb`];
    if (guns.has(id) || !model) return;
    const [{ scene }, skin, relief] = await Promise.all([
      new GLTFLoader().parseAsync((await open(model)).buffer, ''), pictureOf(files[`${at}/skin.webp`], THREE.SRGBColorSpace), pictureOf(files[`${at}/relief.webp`], THREE.NoColorSpace),
    ]);
    const shapes: THREE.BufferGeometry[] = [];
    let barrels: THREE.BufferGeometry | undefined, action: THREE.BufferGeometry | undefined;
    scene.traverse((o) => { if (o instanceof THREE.Mesh) { if (o.name.startsWith('barrels')) barrels = o.geometry as THREE.BufferGeometry; else if (o.name.startsWith('action')) action = o.geometry as THREE.BufferGeometry; else shapes.push(o.geometry as THREE.BufferGeometry); } });
    guns.set(id, { foot: id === 'pistol' ? unload(shapes[0]) : id === 'rifle' || id === 'smg' ? looseMagazine(shapes[0], MAGAZINES[id]) : undefined, body: shapes[0], barrels, action, material: finish(skin, relief) });
  }));
}

/** The colours keep the lack of metal in their alpha, and the relief holds two slopes and the roughness. */
function finish(map: THREE.Texture, relief: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, normalMap: relief, roughness: 1, metalness: 1, normalScale: new THREE.Vector2(1, -1) });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', 'vec4 worn = texture2D(map, vMapUv); diffuseColor.rgb *= worn.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D(normalMap, vNormalMapUv).b;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp((1.0 - worn.a) * 2.0, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(/texture2D\( normalMap, vNormalMapUv \)\.xyz \* 2\.0 - 1\.0/g, 'slopes(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0)'))
      .replace('#include <common>', '#include <common>\nvec3 slopes(vec2 s) { return vec3(s, sqrt(max(0.0, 1.0 - dot(s, s)))); }');
  };
  m.customProgramCacheKey = () => 'gun';
  return m;
}

export const gunReady = (id: WeaponId): boolean => guns.has(id);

/** A gun with its grip at the origin. `barrels` turn about their own middle, and `action` slides back along z, see `actionAt`. */
export function makeGun(id: WeaponId): { root: THREE.Group; magazine?: Magazine; barrels?: THREE.Object3D; action?: THREE.Object3D } {
  const { foot, body, barrels: turning, action: sliding, material } = guns.get(id)!, root = new THREE.Group();
  const add = (g: THREE.BufferGeometry) => { const mesh = new THREE.Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); return mesh; };
  add(body);
  const barrels = turning && add(turning);
  if (barrels) barrels.position.y = GUN_ENDS[id].up;
  let magazine: Magazine | undefined;
  if (foot) { magazine = { foot: add(foot), spare: id === 'pistol' ? wholeMagazine(foot, material) : add(foot) }; magazine.spare.visible = false; root.add(magazine.spare); }
  if (id === 'shotgun') { magazine = { foot: new THREE.Group(), spare: shell() }; magazine.spare.visible = false; root.add(magazine.spare); }
  return { root, barrels, magazine, action: sliding && add(sliding) };
}
