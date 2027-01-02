import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUISES, guisesOf, LOCALS, type Guise, type Local } from '../data/locals';
import type { Fingers } from './fingers';
import { once, open } from './packs';
import { stack } from './surface';

/**
 * Real human bodies in real clothes, made by art/people.py. Like the other models they are not in the repository, and
 * without them the older figures stand in.
 */
const files = import.meta.glob<string>(['./models/people.glb', './models/crew.glb', './models/citizens.glb', './models/park.glb', './models/zoofolk.glb', './models/dockfolk.glb', './models/soldiers.glb', './models/hero.glb', './models/gasbag.glb', './models/townsman.glb', './models/butcher.glb', './models/firefighter.glb', './models/footballer.glb', './models/hick.glb', './models/jogger.glb', './models/paramedic.glb', './models/basketballer.glb', './models/guard.glb', './models/waitress.glb', './models/hoodie.glb', './models/office.glb', './models/mechanic.glb', './models/mother.glb', './models/townswoman.glb', './models/marathoner.glb', './models/tarman.glb', './models/laugher.glb', './models/biker.glb', './models/jumper.glb', './models/courier.glb', './models/riotcop.glb', './models/teddy.glb', './models/baby.glb', './models/people/*.webp', './models/{hero,laugher,gasbag,townsman,butcher,firefighter,footballer,hick,jogger,paramedic,basketballer,guard,waitress,hoodie,office,mechanic,mother,townswoman,marathoner,tarman,biker,jumper,courier,riotcop,teddy,baby}/*.webp', './models/{clowna,clownb,clownc,clownd,stiltman,knifer,strongman,contortionist,deepdiver,balloonman,cargo,craneman,dockwelder,deckhand,frank,camper,hiker,hunter,ranger,coalminer,burgercook,barfly,bathrobe,robber,softballer,crewman,smokejumper,pipeman,hazmat,foreman,electrician,trainee,tourist,clerk,cabbie,theatergoer,cityjogger,dancer,builder,bouncer}.glb', './models/{clowna,clownb,clownc,clownd,stiltman,knifer,strongman,contortionist,deepdiver,balloonman,cargo,craneman,dockwelder,deckhand,frank,camper,hiker,hunter,ranger,coalminer,burgercook,barfly,bathrobe,robber,softballer,crewman,smokejumper,pipeman,hazmat,foreman,electrician,trainee,tourist,clerk,cabbie,theatergoer,cityjogger,dancer,builder,bouncer}/*.webp'], { query: '?url&pack', import: 'default', eager: true });
export const hasPeople = './models/people.glb' in files;

export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'gripL', 'clavR', 'armR', 'foreR', 'handR', 'gripR', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR'] as const;
export type Joint = (typeof JOINTS)[number];
export const PARENT: Record<Joint, Joint | null> = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  clavL: 'chest', armL: 'clavL', foreL: 'armL', handL: 'foreL', gripL: 'handL', clavR: 'chest', armR: 'clavR', foreR: 'armR', handR: 'foreR', gripR: 'handR',
  thighL: 'hips', calfL: 'thighL', footL: 'calfL', thighR: 'hips', calfR: 'thighR', footR: 'calfR',
};
/** Limbs count as hanging straight down, whatever way they pointed when the body was made. */
export const TOWARD: Partial<Record<Joint, string>> = {
  armL: 'foreL', foreL: 'handL', handL: 'gripL', gripL: 'tip.gripL', armR: 'foreR', foreR: 'handR', handR: 'gripR', gripR: 'tip.gripR',
  thighL: 'calfL', calfL: 'footL', thighR: 'calfR', calfR: 'footR',
};
const DOWN = new THREE.Vector3(0, -1, 0);

export interface Shape {
  geometry: THREE.BufferGeometry;
  /** Where each joint is in the standing body, metres. Tips of the hands, feet and head are `tip.` and the joint. */
  at: Record<string, THREE.Vector3>;
  /** Turns the way a limb was made into hanging straight down, and back. */
  fix: Record<Joint, THREE.Quaternion>;
  unfix: Record<Joint, THREE.Quaternion>;
  layer: number;
  sheets: Sheets;
  /** Things worn that are models of their own, by name. Only the hero has them: his bandolier and his sunglasses. */
  worn: Map<string, THREE.BufferGeometry>;
  /** Painted for close looks, so it needs no wear from the shader. */
  fine: boolean;
}
const shapes = new Map<string, Shape>();
/** Smooth random lumps, one to a texel, so the skin needs one lookup where it would mix eight random numbers. */
function lumps(size = 32): THREE.Data3DTexture {
  let seed = 7;
  const t = new THREE.Data3DTexture(Uint8Array.from({ length: size ** 3 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 256), size, size, size);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
const noise3 = { value: lumps() };
/** The pictures of everyone in one file. They reach the graphics card once one of them is seen, so levels without them pay nothing. */
interface Sheets { faces: { value: THREE.DataArrayTexture | null }; bumps: { value: THREE.DataArrayTexture | null } }

/** Files of people. `people` are the dead of every street and the player. The others are those who worked in the sewers, the dead of the city center and of the amusement park, and the crew of the helicopter, made by art/crew.py, art/citizens.py, art/park.py, art/zoofolk.py, art/dockfolk.py and art/soldiers.py. The hero, by art/hero, takes the place of the player among the people. */
export type Folk = 'people' | 'crew' | 'citizens' | 'park' | 'zoofolk' | 'dockfolk' | 'soldiers' | 'hero' | 'gasbag' | 'mother' | 'tarman' | Local | Guise | 'jumper' | 'courier' | 'riotcop' | 'teddy' | 'baby';
/** Made by Brandon in Tripo3D and brought in by art/tripo.py: the bloater, the matron, the tar man, those of the city center, and everybody in LOCALS and GUISES. One sheet each, painted with all their dirt, blood and rot, so the shader only adds wounds. */
const PAINTED: Partial<Record<Folk, number>> = { hero: 4096, gasbag: 2048, mother: 2048, tarman: 2048, ...Object.fromEntries(Object.values({ ...LOCALS, ...GUISES }).flat().map((who) => [who, 2048])), jumper: 2048, courier: 2048, riotcop: 2048, teddy: 2048, baby: 1024 };
const folks = new Map<Folk, { names: string[]; sheets: Sheets }>();
/** The files of people that have been read. */
export const folksRead = (): Folk[] => [...folks.keys()];
/** The shapes of one file that may be drawn together. Whoever wears models of their own is left out. */
export const shapesOf = (folk: Folk): { name: string; geometry: THREE.BufferGeometry }[] =>
  (folks.get(folk)?.names ?? []).filter((n) => n !== 'player' && shapes.get(n)?.sheets === folks.get(folk)!.sheets).map((name) => ({ name, geometry: shapes.get(name)!.geometry }));

/** Reads a file of people, and their pictures if these were put away. */
export async function loadFolk(folk: Folk): Promise<void> {
  const path = `./models/${folk}.glb`;
  if (!hasPeople || !(path in files)) return;
  await once(`folk ${folk}`, async () => { folks.set(folk, enter((await new GLTFLoader().parseAsync((await open(files[path])).buffer, '')).scene, folk in PAINTED)); });
  const { names, sheets } = folks.get(folk)!;
  if (sheets.faces.value) return;
  const wide = PAINTED[folk];
  if (wide) {
    // One large sheet each. The card has its own copy, so ours can go. A level has many of LOCALS and GUISES, so their relief is half as fine, which saves almost half the memory.
    const rough = Object.values({ ...LOCALS, ...GUISES }).flat().includes(folk as Local) ? wide / 2 : wide;
    [sheets.faces.value, sheets.bumps.value] = await Promise.all([stack([open(files[`./models/${folk}/color.webp`])], wide, THREE.SRGBColorSpace), stack([open(files[`./models/${folk}/relief.webp`])], rough, THREE.NoColorSpace)]);
    return;
  }
  // Soldiers are seen from very near, so their pictures are finer.
  const size = folk === 'soldiers' ? 2048 : 1024;
  [sheets.faces.value, sheets.bumps.value] = await Promise.all([
    stack(names.map((n) => open(files[`./models/people/${n}.webp`])), size, THREE.SRGBColorSpace), stack(names.map((n) => open(files[`./models/people/${n}-r.webp`])), size, THREE.NoColorSpace),
  ]);
}
/** Whether a file of people can be seen now: it is there, read, and not put away. */
export const folkReady = (folk: Folk): boolean => !!folks.get(folk)?.sheets.faces.value;
/** Forgets the pictures of a file of people, which take most of the memory. */
export function putAwayFolk(folk: Folk): void {
  const sheets = folks.get(folk)?.sheets;
  for (const s of sheets ? [sheets.faces, sheets.bumps] : []) { s.value?.dispose(); s.value = null; }
}

/** Older ones whose place in the game was taken, so that nobody has to read their pictures. */
const replaced = (name: string): boolean => { const now = guisesOf(name.replace(/^(pa|do)|\d+$/g, ''), name.startsWith('do') ? 'docks' : undefined); return /^(pa|do)/.test(name) && now.length > 0 && now.every((n) => `./models/${n}.glb` in files); };

/** Takes in everyone of one file. */
function enter(scene: THREE.Object3D, fine = false): { names: string[]; sheets: Sheets } {
  const names: string[] = [], rough = new Map<string, THREE.BufferGeometry>(), middle = new Map<string, THREE.BufferGeometry>(), worn = new Map<string, THREE.BufferGeometry>(), sheets: Sheets = { faces: { value: null }, bumps: { value: null } };
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const at: Shape['at'] = {}, bones = o.skeleton.bones;
    const real = (b: THREE.Object3D) => ((b.userData.name as string | undefined) ?? b.name).replace(/_\d+$/, '').replace(/^tip(?=[a-z])/, 'tip.');
    bones.forEach((b) => { b.getWorldPosition((at[real(b)] = new THREE.Vector3())); b.children.forEach((c) => { if (real(c).startsWith('tip')) c.getWorldPosition((at[real(c)] = new THREE.Vector3())); }); });
    // The file lists bones in an order of its own.
    const order = bones.map((b) => JOINTS.indexOf(real(b) as Joint)), g = o.geometry as THREE.BufferGeometry, index = g.getAttribute('skinIndex');
    for (let i = 0; i < index.count; i++) index.setXYZW(i, Math.max(0, order[index.getX(i)]), Math.max(0, order[index.getY(i)]), Math.max(0, order[index.getZ(i)]), Math.max(0, order[index.getW(i)]));
    const fix = {} as Shape['fix'], unfix = {} as Shape['unfix'];
    for (const j of JOINTS) {
      const end = TOWARD[j];
      fix[j] = end ? new THREE.Quaternion().setFromUnitVectors(at[end].clone().sub(at[j]).normalize(), DOWN) : new THREE.Quaternion();
      unfix[j] = fix[j].clone().invert();
    }
    const full = (o.userData.name as string | undefined) ?? o.name;
    if (full.endsWith('.low')) { rough.set(full.slice(0, -4), g); return; }
    if (full.endsWith('.mid')) { middle.set(full.slice(0, -4), g); return; }
    const name = full.replace(/[._]\d+$/, '');
    if (replaced(name)) return;
    if (fine && name.includes('.')) { worn.set(name.split('.')[1], g); return; }
    shapes.set(name, { geometry: g, at, fix, unfix, layer: names.push(name) - 1, sheets, worn, fine });
  });
  for (const [name, low] of rough) shapes.get(name)!.geometry = withShadow(shapes.get(name)!.geometry, low, middle.get(name));
  return { names, sheets };
}

/** Puts a rough copy behind the fine one, and behind that the one for crowds, if there is any. Only the first is normally drawn; see Person and Throng. */
function withShadow(fine: THREE.BufferGeometry, low: THREE.BufferGeometry, middle?: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = mergeGeometries(middle ? [fine, low, middle] : [fine, low]);
  g.userData.fine = fine.index!.count; g.userData.low = low.index!.count;
  // A crowd has no use for the points of the fine one then.
  g.userData.spare = middle ? fine.getAttribute('position').count : 0;
  g.setDrawRange(0, fine.index!.count);
  return g;
}

/** Numbered looks of one sort, such as walker1 and walker2. */
export const looksOf = (kind: string): string[] => [...shapes.keys()].filter((n) => n.replace(/\d+$/, '') === kind).sort();

const WOUNDS = 5;

const UNFIX = new THREE.Matrix4();
/** One posed human. Every joint takes a turn measured from standing straight with the arms at the sides. */
export class Person {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<Joint, THREE.Bone>;
  readonly at: Shape['at'];
  readonly mesh: THREE.SkinnedMesh;
  readonly material: THREE.MeshStandardMaterial;
  /** What he wears that is a model of its own, by name. Each may be hidden. */
  readonly worn: Record<string, THREE.SkinnedMesh> = {};
  private readonly shape: Shape;
  private readonly wounds = Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  private nextWound = 0;
  /** How far a belly full of gas has blown up, 0 to 1. */
  readonly swell = { value: 0 };
  /** Lets the wind into long hair and the hem of a gown: how far they hang off, and the time. Only for those who float. */
  blow({ x, y, z }: THREE.Vector3, time: number): void { factsOf.get(this.material)!.belly.value.set(x, y, z, -2 - (time % 600)); }
  /** The file it came from. */
  readonly folk?: Folk;

  /** `rot` is 0 for the living and up to 1 for the long dead. */
  constructor(readonly name: string, rot: number, seed: number) {
    const shape = (this.shape = shapes.get(name)!), { at } = shape;
    this.at = at;
    this.folk = [...folks].find(([, f]) => f.sheets === shape.sheets)?.[0];
    for (const j of JOINTS) {
      const parent = PARENT[j], b = (this.bones[j] = new THREE.Bone());
      b.position.copy(at[j]);
      if (parent) { b.position.sub(at[parent]); this.bones[parent].add(b); }
    }
    this.material = skin(shape, rot, seed, this.wounds, /^(bloater|gasbag|mother)/.test(name) ? this.swell : null, !name.startsWith('mother'));
    this.mesh = new THREE.SkinnedMesh(shape.geometry, this.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    const { geometry } = shape, fine = geometry.userData.fine as number | undefined;
    if (fine) {
      this.mesh.onBeforeShadow = () => geometry.setDrawRange(fine, geometry.userData.low as number);
      this.mesh.onAfterShadow = () => geometry.setDrawRange(0, fine);
    }
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3);
    this.mesh.add(this.bones.hips);
    this.root.add(this.mesh);
    const inverses = JOINTS.map((j) => new THREE.Matrix4().makeTranslation(-at[j].x, -at[j].y, -at[j].z));
    // Nothing hangs on most skeletons, so there is no need to look through one for each picture and each shadow. What is put on a bone brings it back.
    const { hips } = this.bones; hips.visible = false;
    for (const b of Object.values(this.bones)) b.add = (...o) => { hips.visible = true; return THREE.Object3D.prototype.add.apply(b, o) as THREE.Bone; };
    this.mesh.bind(new THREE.Skeleton(JOINTS.map((j) => this.bones[j]), inverses), new THREE.Matrix4());
    for (const [thing, g] of shape.worn) {
      // Dark lenses let a little through, so there are eyes behind them. Light on him, such as a hit, falls on them too.
      const glass = thing === 'shades', m = glass ? skin(shape, rot, seed, this.wounds, null) : this.material, o = (this.worn[thing] = new THREE.SkinnedMesh(g, m));
      if (glass) { m.transparent = true; m.alphaTest = 0; m.emissive = this.material.emissive; }
      o.name = thing; o.receiveShadow = true; o.boundingSphere = this.mesh.boundingSphere;
      o.bind(this.mesh.skeleton, new THREE.Matrix4());
      this.root.add(o);
    }
  }

  /** Only the player has them. Whoever turns the whole grip gets them straight, and may bend them after that. */
  fingers: Fingers | null = null;

  /** Turns a joint, relative to the one it hangs from. */
  turn(j: Joint, q: THREE.Quaternion): void {
    if (this.fingers && (j === 'gripL' || j === 'gripR')) this.fingers.rest(j === 'gripL' ? 'L' : 'R');
    const parent = PARENT[j], b = this.bones[j].quaternion;
    b.copy(q).multiply(this.shape.fix[j]);
    if (parent) b.premultiply(this.shape.unfix[parent]);
  }

  /** Where a joint is and how it is turned, measured the way `turn` takes it, in the space of the root. */
  facing(j: Joint, out: THREE.Matrix4): THREE.Matrix4 {
    this.bones.hips.updateWorldMatrix(true, true);
    return out.copy(this.root.matrixWorld).invert().multiply(this.bones[j].matrixWorld).multiply(UNFIX.makeRotationFromQuaternion(this.shape.unfix[j]!));
  }

  /** Opens a bullet wound. The spot is where it would be on the standing body. */
  wound(x: number, y: number, z: number, size: number): void {
    this.wounds[this.nextWound++ % WOUNDS].set(x, y, z, size);
  }

  dispose(): void { this.material.dispose(); this.worn.shades?.material && (this.worn.shades.material as THREE.Material).dispose(); this.mesh.skeleton.dispose(); }
}

/** What sets one body apart from the next in the shader. */
interface Facts {
  look: { value: number }; own: { value: number }; rot: { value: number }; seed: { value: number }; mess: { value: number }; swell: { value: number };
  dye: { value: THREE.Color }; mouth: { value: THREE.Vector3 }; hand: { value: THREE.Vector3 }; belly: { value: THREE.Vector4 }; wounds: { value: THREE.Vector4[] };
}
const factsOf = new WeakMap<THREE.Material, Facts>();

/** Skin, cloth and hair, and what death, dirt and bullets did to them. */
function skin(shape: Shape, rot: number, seed: number, wounds: THREE.Vector4[], swell: { value: number } | null, lit = true): THREE.MeshStandardMaterial {
  const own = shape.fine && rot > 0; // One of the dead with all its rot painted on.
  if (own) rot = 0;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, alphaTest: 0.42, side: shape.fine ? THREE.DoubleSide : THREE.FrontSide }), { at } = shape;
  const chance = (n: number) => { const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  // Clothes come in few colours, so each wearer gets a slightly different one.
  const dye = new THREE.Color().setHSL(chance(1), (own ? 0.2 : 0.35) * chance(2), 0.5).multiplyScalar(2);
  const facts: Facts = {
    look: { value: shape.layer }, own: { value: Number(own) }, rot: { value: rot }, seed: { value: chance(3) * 40 }, dye: { value: dye }, wounds: { value: wounds },
    mouth: { value: at.head.clone().add(new THREE.Vector3(0, 0.035, 0.1)) }, hand: { value: at.gripL }, mess: { value: rot * (0.35 + chance(4) * 0.65) },
    swell: swell ?? { value: 0 }, belly: { value: new THREE.Vector4(0, at.chest.y * 0.5 + at.hips.y * 0.5, at.hips.z + 0.36, !lit ? -1 : swell && !own ? 1 : 0) },
  };
  factsOf.set(m, facts);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shape.sheets, { noise3, fine: { value: Number(shape.fine) } }, facts);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float swell, own; uniform vec4 belly; varying vec2 vSpot; varying vec3 vRest, vRestNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = uv; vRest = position; vRestNormal = normal;\nif (swell > 0.0) transformed += (own > 0.5 ? normalize(position - vec3(0.0, belly.y, belly.z - 0.42)) : normal) * swell * (0.025 + 0.13 * exp(-dot(position - belly.xyz, position - belly.xyz) * 9.0));\nif (belly.w < -1.5) { // See Person.blow.\n  float when = -belly.w, hem = smoothstep(0.92, 0.46, position.y) * dot(skinWeight, vec4(lessThan(skinIndex, vec4(0.5)))), locks = smoothstep(1.64, 1.42, position.y) * smoothstep(0.07, 0.15, length(position.xz)) * dot(skinWeight, vec4(lessThan(abs(skinIndex - 4.0), vec4(0.5))));\n  transformed += belly.xyz * (hem * hem + locks * 0.45) + vec3(sin(when * 2.3 + position.y * 9.0 + position.z * 8.0), 0.35 * sin(when * 1.9 + position.x * 9.0), cos(when * 2.7 + position.x * 10.0 + position.y * 5.0)) * (0.028 * hem + 0.014 * locks);\n}');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray faces, bumps; uniform highp sampler3D noise3; uniform float look, rot, seed, mess, swell; uniform float fine, own; uniform vec4 belly; float boil = 0.0, bilious = 0.0; uniform vec3 dye, mouth, hand; uniform vec4 wounds[${WOUNDS}];
        varying vec2 vSpot; varying vec3 vRest, vRestNormal; vec3 relief; float wet = 0.0, open = 0.0, pit = 0.0;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float lump(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          // It has one size only. Said outright, whatever is in a branch can be left out where the branch is not taken.
          return textureLod(noise3, (i + f + 0.5) / 32.0, 0.0).r;
        }
        float rough3(vec3 p) { return lump(p) * 0.55 + lump(p * 2.3 + 5.0) * 0.3 + lump(p * 5.1 + 9.0) * 0.15; }`)
      .replace('#include <map_fragment>', `
        vec4 tex = texture(faces, vec3(vSpot, look));
        relief = texture(bumps, vec3(vSpot, look)).rgb;
        diffuseColor = vec4(tex.rgb, tex.a);`)
      .replace('#include <color_fragment>', `{
          float kind = floor(vColor.r * 4.0 + 0.5);
          vec3 p = vRest + seed; vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11));
          float big = rough3(p * 4.0), small = rough3(p * 17.0);
          if (kind < 0.5) {
            // Blood drains, flesh darkens in patches, and veins show.
            vec3 dead = mix(vec3(0.6, 0.64, 0.5), vec3(0.42, 0.4, 0.42), smoothstep(0.4, 0.7, big)) * (0.18 + l * 0.75);
            dead *= mix(1.0, 0.4, smoothstep(0.55, 0.72, small));
            float vein = 1.0 - smoothstep(0.0, 0.035, abs(big - 0.5)); dead = mix(dead, dead * vec3(0.6, 0.55, 0.72), vein * 0.7);
            float sore = smoothstep(0.62, 0.72, rough3(p * 8.0 + 31.0)); dead = mix(dead, vec3(0.13, 0.022, 0.016) * (0.5 + small), sore * 0.9); wet += sore * 0.7 * rot;
            c = mix(c * mix(0.72, 0.74, fine), dead * 0.5, rot);
          } else if (kind < 2.5) {
            vec3 worn = mix(vec3(l), c, mix(mix(0.85, 1.0, fine), 0.72, rot)) * mix(vec3(1.0), dye, max(rot * 0.8, own * 0.7)) * mix(1.0, 0.65 + 0.5 * fract(seed * 1.7), own);
            float hem = smoothstep(0.75, 0.05, vRest.y), dirt = smoothstep(0.38, 0.68, big * 0.6 + small * 0.4 + hem * 0.22);
            worn = mix(worn, vec3(0.05, 0.04, 0.028), dirt * mix(0.4 - 0.32 * fine, 0.68, rot));
            c = worn * mix(mix(0.75, 0.62, fine), 0.62, rot);
            // Torn to the skin.
            float tear = kind < 1.5 ? smoothstep(0.7, 0.712, rough3(p * vec3(6.0, 9.0, 6.0) + 17.0)) * rot : 0.0;
            float frayed = kind < 1.5 ? smoothstep(0.665, 0.705, rough3(p * vec3(6.0, 9.0, 6.0) + 17.0)) * rot : 0.0;
            c = mix(c * (1.0 - 0.55 * frayed), mix(vec3(0.17, 0.15, 0.11), vec3(0.09, 0.012, 0.01), smoothstep(0.4, 0.6, small)), tear); wet += tear * 0.4; pit = frayed;
          } else if (kind < 3.5) c *= mix(mix(0.8, 0.55 - 0.41 * vColor.g, fine), 0.32 + 0.3 * small, rot);
          else {
            // Clouded eyes.
            c = mix(c, vec3(0.62, 0.6, 0.45), rot * 0.85); wet = 1.0;
          }
          if (belly.w > 0.5) {
            // Rotten through with gas. The shirt has split over the belly, the skin is green, tight and covered in boils.
            float away = distance(vRest, belly.xyz + vec3(0.0, -0.02, 0.0)), split = kind > 0.5 && kind < 1.5 ? smoothstep(0.012, -0.012, away - 0.27 - (rough3(p * vec3(14.0, 5.0, 14.0)) - 0.5) * 0.3) * step(0.0, vRestNormal.z + 0.35) : 0.0;
            float bare = kind < 0.5 ? 1.0 : split;
            vec3 gas = mix(vec3(0.1, 0.17, 0.025), vec3(0.04, 0.085, 0.018), smoothstep(0.35, 0.65, big)) * (0.55 + 0.7 * small) * 0.5;
            float vein = 1.0 - smoothstep(0.0, 0.03, abs(rough3(p * 5.0 + 11.0) - 0.5)); gas = mix(gas, vec3(0.02, 0.022, 0.02), vein * 0.75);
            float bruise = smoothstep(0.55, 0.7, rough3(p * 6.0 + 3.0)); gas = mix(gas, vec3(0.045, 0.014, 0.02), bruise * 0.75);
            // Boils in two sizes: one to a cell at most, each a dome with a yellow head.
            for (float size = 9.0; size < 25.0; size += 14.0) {
              vec3 grid = p * size + vec3(lump(p * 5.0), lump(p * 5.0 + 4.0), lump(p * 5.0 + 8.0)) * 1.6, cell = floor(grid), spot = fract(grid) - 0.5;
              float r = 0.12 + 0.15 * hash(cell + 3.0), d = length(spot - (vec3(hash(cell), hash(cell + 7.0), hash(cell + 13.0)) - 0.5) * 0.44);
              boil = max(boil, step(0.6 - 0.3 * smoothstep(0.42, 0.1, away), hash(cell + 21.0)) * sqrt(max(0.0, 1.0 - d * d / (r * r))) * bare * step(vRest.y, mouth.y - 0.1));
            }
            gas = mix(gas, vec3(0.09, 0.022, 0.015), smoothstep(0.0, 0.35, boil) * 0.8); gas = mix(gas, vec3(0.2, 0.2, 0.035), smoothstep(0.7, 0.95, boil));
            // Skin that stretched too far and split.
            float gash = smoothstep(0.6, 0.63, rough3(p * vec3(6.0, 11.0, 6.0) + 51.0) + 0.05 * smoothstep(0.4, 0.1, away)) * (1.0 - step(0.05, boil)) * step(vRest.y, mouth.y - 0.12);
            gas = mix(gas, mix(vec3(0.1, 0.01, 0.007), vec3(0.022, 0.003, 0.003), small), gash); open = max(open, gash * 0.35 * bare); gash *= bare;
            c = mix(c, gas, bare * 0.93); wet = max(wet * (1.0 - split), gash + bare * (0.12 + 0.3 * smoothstep(0.4, 0.6, small) + boil * 0.4));
            bilious = bare * (smoothstep(0.7, 0.95, boil) + 0.35 * smoothstep(0.34, 0.05, away));
            // Bile has soaked whatever is left of the clothes.
            c *= mix(kind < 1.5 ? 0.22 : 0.6, 1.0, bare); float soak = smoothstep(0.62, 0.3, away + (small - 0.5) * 0.2) * (1.0 - bare) * step(kind, 2.5); c = mix(c, c * 0.4 + vec3(0.012, 0.016, 0.004), soak); wet = max(wet, soak * 0.6);
          }
          // Light shines through a painted belly that is about to burst.
          if (own > 0.5) bilious = kind < 0.5 && belly.w > -0.5 ? smoothstep(0.5, 0.1, distance(vRest, belly.xyz)) * (0.4 + small) : 0.0;
          // What it has eaten: down the chin and the chest, and on both hands.
          vec3 v = vRest - mouth; v.y *= v.y < 0.0 ? 0.34 : 2.6; v.x *= 1.25; v.z = min(0.0, v.z + 0.06) * 3.0;
          float fed = smoothstep(0.2 + 0.12 * mess, 0.02, length(v) - (small - 0.5) * 0.13 - (rough3(vec3(p.x * 26.0, p.y * 2.5, p.z * 9.0)) - 0.5) * 0.22);
          fed = max(fed, smoothstep(0.24, 0.05, distance(vec3(abs(vRest.x), vRest.yz), hand) + (small - 0.5) * 0.24));
          float spray = rough3(p * 5.2 + 71.0) * 0.72 + small * 0.2 + rough3(p * 41.0) * 0.08 + (mess - 0.6) * 0.1, splash = smoothstep(0.575, 0.625, spray);
          float red = clamp(max(fed * step(0.3, mess + 0.2), splash) * rot, 0.0, 1.0) * (kind > 3.5 ? 0.0 : 1.0);
          float shed = red;
          // The end is one that Direct3D's compiler cannot tell beforehand, or it would write out every round.
          for (int i = 0, n = min(${WOUNDS}, int(abs(cameraPosition.y)) + 99); i < n; i++) {
            if (wounds[i].w <= 0.0) continue;
            vec3 to = vRest - wounds[i].xyz; to.y *= to.y < 0.0 ? 0.5 : 1.0;
            float d = length(to) + (small - 0.5) * 0.09;
            red = max(red, smoothstep(wounds[i].w * 2.6, wounds[i].w, d)); open = max(open, smoothstep(wounds[i].w * 0.42, wounds[i].w * 0.3, d));
          }
          // Bloaters bring up bile, and only bullets draw blood.
          // What is old has dried brown into the weave, darkest around the edge of each stain. What is new is dark, red and wet.
          float fresh = smoothstep(0.0, 0.25, red - shed), rim = shed * (1.0 - smoothstep(0.55, 1.0, shed));
          vec3 dried = mix(vec3(0.021, 0.0062, 0.0038), vec3(0.008, 0.0024, 0.0018), smoothstep(0.3, 0.7, small)) * (1.0 - rim * 1.6) * (0.55 + 0.9 * clamp(relief.b, 0.0, 1.0));
          vec3 spilt = mix(dried, mix(vec3(0.05, 0.0035, 0.0028), vec3(0.018, 0.0012, 0.0012), smoothstep(0.35, 0.65, small)), fresh);
          if (belly.w > 0.5) { spilt = mix(vec3(0.016, 0.022, 0.005) * (0.6 + small), spilt, step(shed, red - 0.001)); red *= shed > 0.0 && shed == red ? 0.6 * smoothstep(0.3, 0.6, small + 0.1) : 1.0; }
          c = mix(c, belly.w > 0.5 ? spilt : spilt + c * 0.06 * (1.0 - fresh), red * 0.95);
          c = mix(c, vec3(0.012, 0.0008, 0.0008), belly.w > 0.5 ? open * open : open); wet = max(wet, red * (belly.w > 0.5 ? 0.8 : mix(kind > 0.5 && kind < 3.5 ? 0.12 : 0.45, 0.85, fresh)));
          // Nothing filthy is white, however bright the torch.
          diffuseColor.rgb = c * (1.0 - 0.22 * own) / (1.0 + max(rot, own) * 1.6 * max(0.0, max(c.r, max(c.g, c.b)) - 0.12));
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(relief.b, 0.1, 1.0), 0.24, clamp(wet, 0.0, 1.0));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness + fine * vColor.b * (1.0 - clamp(wet, 0.0, 1.0));')
      .replace('#include <normal_fragment_maps>', `{
          vec2 tip = relief.xy * 2.0 - 1.0;
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vSpot), st1 = dFdy(vSpot);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0), T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
          normal = normalize(mat3(T * k, B * k, normal) * vec3(tip * 1.3, sqrt(max(0.05, 1.0 - dot(tip, tip)))));
          // Wounds and tears have depth.
          float h = boil * 0.014 - (open * 0.02 + pit * 0.004); vec3 r1 = cross(q1, normal), r2 = cross(normal, q0); float dt = dot(q0, r1);
          normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2));
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(0.5, 0.75, 0.06) * bilious * (belly.w * 0.018 + swell * swell * 0.9);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (vColor.r > 0.7 && vColor.r < 0.8) material.specularColor *= 0.4;');
  };
  m.customProgramCacheKey = () => 'person';
  return m;
}

/** Groups of four numbers that say all there is to know about one body in a crowd, see `putFacts`. */
export const FACTS = 6 + WOUNDS;

/** Writes down what `throngSkin` reads. */
export function putFacts({ material }: Person, to: Float32Array, at: number): void {
  const f = factsOf.get(material)!, { emissive: light, emissiveIntensity: bright } = material, { dye: { value: d }, mouth: { value: m }, hand: { value: h }, belly: { value: b } } = f;
  to[at] = f.look.value; to[at + 1] = f.rot.value; to[at + 2] = f.seed.value; to[at + 3] = f.mess.value;
  to[at + 4] = d.r; to[at + 5] = d.g; to[at + 6] = d.b; to[at + 7] = f.own.value;
  to[at + 8] = m.x; to[at + 9] = m.y; to[at + 10] = m.z;
  to[at + 12] = h.x; to[at + 13] = h.y; to[at + 14] = h.z;
  to[at + 16] = b.x; to[at + 17] = b.y; to[at + 18] = b.z; to[at + 19] = b.w;
  to[at + 20] = f.swell.value; to[at + 21] = light.r * bright; to[at + 22] = light.g * bright; to[at + 23] = light.b * bright;
  f.wounds.value.forEach((w, i) => w.toArray(to, at + 24 + i * 4));
}

/** Puts `by` in the place of `what`, which must be there. */
function swap(text: string, ...pairs: [what: string, by: string][]): string {
  for (const [what, by] of pairs) {
    if (!text.includes(what)) throw new Error(`The skin of a crowd does not find ${what}`);
    text = text.replace(what, () => by);
  }
  return text;
}
/** Everyone's joints lie in one picture, a row for each body. The number of the piece that is being drawn is the row. */
const JOINTED: [string, string][] = [
  ['#include <batching_pars_vertex>', `#include <batching_pars_vertex>
    in vec4 skinIndex, skinWeight; uniform highp sampler2D bones;
    mat4 boneOf(float j) { ivec2 p = ivec2(int(j + 0.5) * 4, gl_DrawID); return mat4(texelFetch(bones, p, 0), texelFetch(bones, p + ivec2(1, 0), 0), texelFetch(bones, p + ivec2(2, 0), 0), texelFetch(bones, p + ivec2(3, 0), 0)); }`],
  ['#include <batching_vertex>', 'mat4 batchingMatrix = mat4(1.0), bent = boneOf(skinIndex.x) * skinWeight.x + boneOf(skinIndex.y) * skinWeight.y + boneOf(skinIndex.z) * skinWeight.z + boneOf(skinIndex.w) * skinWeight.w;'],
  ['#include <skinning_vertex>', 'transformed = (bent * vec4(transformed, 1.0)).xyz;'],
];
const FACT = 'uniform highp sampler2D facts; vec4 fact(int i) { return texelFetch(facts, ivec2(i, WHO), 0); }';

/** The skin of everyone in one file at once. `bones` and `facts` have a row for each of them. */
export function throngSkin(folk: Folk, bones: THREE.Texture, facts: THREE.Texture): THREE.MeshStandardMaterial {
  const m = skin(shapes.get(shapesOf(folk)[0].name)!, 0, 1, [], null), base = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    base.call(m, s, renderer);
    for (const name of Object.keys(factsOf.get(m)!)) delete s.uniforms[name];
    Object.assign(s.uniforms, { bones: { value: bones }, facts: { value: facts } });
    s.vertexShader = swap(s.vertexShader, ...JOINTED,
      ['uniform float swell, own; uniform vec4 belly;', `flat varying int vWho; float swell, own; vec4 belly;\n#define WHO gl_DrawID\n`],
      ['#include <skinnormal_vertex>', 'objectNormal = mat3(bent) * objectNormal;'],
      ['#include <begin_vertex>', 'vWho = gl_DrawID; swell = fact(5).x; own = fact(1).w; belly = fact(4);\n#include <begin_vertex>'],
      ['uniform highp sampler2D bones;', `uniform highp sampler2D bones; ${FACT}`]);
    s.fragmentShader = swap(s.fragmentShader,
      ['uniform float look, rot, seed, mess, swell; uniform float fine, own; uniform vec4 belly;', `flat varying int vWho; float look, rot, seed, mess, swell, own; uniform float fine; vec4 belly;\n#define WHO vWho\n${FACT}`],
      [`uniform vec3 dye, mouth, hand; uniform vec4 wounds[${WOUNDS}];`, `vec3 dye, mouth, hand; vec4 wounds[${WOUNDS}];`],
      ['vec4 diffuseColor = vec4( diffuse, opacity );', `vec4 f0 = fact(0), f1 = fact(1), f5 = fact(5); look = f0.x; rot = f0.y; seed = f0.z; mess = f0.w; dye = f1.rgb; own = f1.w; mouth = fact(2).xyz; hand = fact(3).xyz; belly = fact(4); swell = f5.x;
        for (int i = 0; i < ${WOUNDS}; i++) wounds[i] = fact(6 + i);
        vec4 diffuseColor = vec4( diffuse, opacity );`],
      ['vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = f5.yzw;']);
  };
  m.customProgramCacheKey = () => 'throng';
  return m;
}

/** What casts their shadows. */
export function throngShade(bones: THREE.Texture): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => { s.uniforms.bones = { value: bones }; s.vertexShader = swap(s.vertexShader, ...JOINTED); };
  m.customProgramCacheKey = () => 'throngshade';
  return m;
}
