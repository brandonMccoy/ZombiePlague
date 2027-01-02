import { Beast } from './beast';
import { Dog } from './dog';
import * as THREE from 'three';
import type { LevelDef } from '../data/level';
import { guisesOf, isLocal, LOCALS } from '../data/locals';
import type { WeaponId } from '../data/weapons';
import type { ZombieId } from '../data/zombies';
import type { Rng } from '../sim/math';
import { Ghoul, ghoulReady } from './ghoul';
import { Glutton } from './glutton';
import { Fingers } from './fingers';
import { Crab } from './crab';
import { makeChainsaw, SAW_ENDS } from './chainsaw';
import { GUN_ENDS, gunReady, type Magazine, makeGun } from './guns';
import { makeBody, reachFor, shapeOf, type Body } from './body';
import { Kit, makePaint, type Paint } from './kit';
import { hasModel, hasModels, variants } from './models';
import { folkReady, hasPeople, looksOf, Person } from './people';
import { makeFlesh } from './surface';
import { isZoo, ZooBeast, zooReady } from './zooanimals';

/** Characters stand on y = 0 and face +z. Limbs pivot at the shoulder or hip. */
export interface Rig {
  root: THREE.Group;
  /** Everything above the hips, for leaning and turning. */
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D; armR: THREE.Object3D;
  legL: THREE.Object3D; legR: THREE.Object3D;
  /** Elbows and knees, which only the Blender characters have. */
  body?: Body;
}

function assemble(parts: { torso: Kit; head: Kit; armL: Kit; armR: Kit; leg: () => Kit }, dims: { hip: number; shoulder: number; neck: number; armX: number; legX: number }, material?: THREE.Material): Rig {
  const root = new THREE.Group(), torso = parts.torso.build(material), head = parts.head.build(material);
  const armL = parts.armL.build(material), armR = parts.armR.build(material);
  const legL = parts.leg().build(material), legR = parts.leg().build(material);
  Object.entries({ torso, head, armL, armR, legL, legR }).forEach(([name, part]) => { part.name = name; });
  torso.position.y = dims.hip;
  head.position.y = dims.neck - dims.hip;
  armL.position.set(dims.armX, dims.shoulder - dims.hip, 0);
  armR.position.set(-dims.armX, dims.shoulder - dims.hip, 0);
  legL.position.set(dims.legX, dims.hip, 0);
  legR.position.set(-dims.legX, dims.hip, 0);
  torso.add(head, armL, armR);
  root.add(torso, legL, legR);
  return { root, torso, head, armL, armR, legL, legR };
}

export interface PlayerModel extends Rig {
  /** Attach weapon models here. */
  hand: THREE.Group;
  /** Height of the hips at rest. */
  hip: number;
  /** Puts both hands on this weapon. `reload` runs 0 to 1 and back while the left hand fetches a magazine. Call after moving the hand. */
  hold(id: WeaponId, reload: number): void;
  person?: Person;
}

/** Where the left wrist goes on each gun, measured from the grip. */
const FOREND: Record<WeaponId, [number, number, number]> = {
  pistol: [0.035, -0.09, -0.05], shotgun: [0.03, -0.045, 0.24], smg: [0.03, -0.08, 0.13], rifle: [0.03, -0.045, 0.22], minigun: [0.02, 0.27, 0.21], flamethrower: [0.03, -0.07, 0.45], chainsaw: [0.02, 0.24, 0.2],
};
const RIGHT_POLE = new THREE.Vector3(-0.75, -1, -0.25), LEFT_POLE = new THREE.Vector3(0.7, -1, -0.1), HIP_POUCH = new THREE.Vector3(0.16, 0.02, 0.16);

export function makePlayer(): PlayerModel {
  if (hasPeople) {
    const person = new Person('player', 0, 3), hand = new THREE.Group(), none = new THREE.Object3D();
    person.fingers = Fingers.of(person);
    person.root.add(hand);
    return { root: person.root, person, hand, hip: 0, hold: () => {}, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (hasModels) {
    const body = makeBody('player', makePaint()), hand = new THREE.Group(), target = new THREE.Vector3();
    body.torso.add(hand);
    return {
      ...body, body, hand, hip: body.torso.position.y,
      hold(id, reload) {
        hand.updateMatrix();
        reachFor(body.armR, body.foreR, body.upper, body.lower, target.set(-0.02, -0.085, -0.075).applyMatrix4(hand.matrix), RIGHT_POLE);
        target.set(...FOREND[id]).applyMatrix4(hand.matrix).lerp(HIP_POUCH, reload);
        reachFor(body.armL, body.foreL, body.upper, body.lower, target, LEFT_POLE);
      },
    };
  }
  const jacket = 0xc9682c, dark = 0x2b3038, skin = 0xd9a27c, pants = 0x3d4a63;
  const arm = () => new Kit().box(0.17, 0.36, 0.18, 0, -0.14, 0, jacket).box(0.14, 0.34, 0.14, 0, -0.45, 0, jacket).box(0.13, 0.12, 0.13, 0, -0.66, 0, dark);
  const rig = assemble({
    torso: new Kit()
      .box(0.52, 0.6, 0.3, 0, 0.32, 0, jacket).box(0.46, 0.1, 0.28, 0, 0.03, 0, dark)
      .box(0.42, 0.36, 0.06, 0, 0.36, 0.16, 0x39424d)
      .box(0.4, 0.46, 0.2, 0, 0.36, -0.24, 0x5a6238).box(0.42, 0.12, 0.16, 0, 0.64, -0.24, 0x8c7a4e),
    head: new Kit()
      .box(0.28, 0.3, 0.28, 0, 0.16, 0, skin).box(0.32, 0.12, 0.32, 0, 0.3, 0, 0x7e2f2a)
      .box(0.28, 0.04, 0.16, 0, 0.26, 0.2, 0x7e2f2a).box(0.3, 0.16, 0.08, 0, 0.16, -0.13, 0x3a2a20),
    armL: arm(), armR: arm(),
    leg: () => new Kit().box(0.2, 0.42, 0.22, 0, -0.2, 0, pants).box(0.17, 0.36, 0.18, 0, -0.55, 0, pants).box(0.19, 0.14, 0.3, 0, -0.78, 0.05, dark),
  }, { hip: 0.86, shoulder: 1.4, neck: 1.5, armX: 0.34, legX: 0.13 });
  return { ...rig, hand: addHand(rig), hip: 0.86, hold: () => {} };
}

function addHand(rig: Rig): THREE.Group {
  const hand = new THREE.Group();
  hand.position.set(0, 0.42, 0.5);
  rig.torso.add(hand);
  // Both arms reach forward to the weapon.
  rig.armR.rotation.set(-1.45, 0.42, 0);
  rig.armL.rotation.set(-1.45, -0.42, 0);
  return hand;
}

const SKINS = [0x8ea877, 0x7f9a80, 0x9aa382, 0x86a08f];
const SHIRTS = [0x6d3f3f, 0x46586b, 0x70654a, 0x5a4a63, 0x8a8474, 0x3f5c50];
const TROUSERS = [0x2f3440, 0x4a4238, 0x39424a];
const BLOOD = 0x6b1212, GOWN = 0x5f7472;

export interface ZombieModel extends Rig { material: Paint; /** The real human this one is, when there are any. */ person?: Person; dog?: Dog; gator?: Beast<'gator'>; deer?: Beast<'deer'>; rat?: Beast<'rat'>; ghoul?: Ghoul; glutton?: Glutton; crab?: Crab; zoo?: ZooBeast; /** How far its fat hangs back, metres. Only matrons have it. */ sway?: THREE.Vector3 }

const LOOKS = 6;
const looks = new Map<ZombieId, ZombieModel[]>();
/** Blender looks: which model, and its shirt colour. */
const outfits = new Map<ZombieId, { name: string; tint: number }[]>();

/** Builds every zombie look up front, so one appearing mid fight only needs a cheap copy. */
export function prepareZombies(rng: Rng): void {
  for (const kind of ['walker', 'runner', 'brute', 'bloater', 'matron', 'crawler'] as const) {
    if (looks.has(kind)) continue;
    // Models built before a kind was added lack it.
    if (variants(kind).length) dress(kind, rng);
    else looks.set(kind, Array.from({ length: kind === 'walker' || kind === 'runner' ? LOOKS : 3 }, () => buildZombie(kind, rng)));
  }
}

const LAMP = new THREE.SphereGeometry(0.02, 8, 6), LIT = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.2, 2.8) });

/** The blank eyes of the laughing woman, from her head joint. They glow faintly, so they are seen in the dark before she is. */
const EYE = new THREE.SphereGeometry(0.01, 10, 8), BLANK = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.235, 0.225) }), EYES = [new THREE.Vector3(-0.036, 0.113, 0.134), new THREE.Vector3(0.031, 0.113, 0.134)];

/** What the dead of a place wear there. Whoever falls out of a building was at work in it. */
function localsOf(kind: ZombieId, crew: LevelDef['crew']): string[] {
  const own = ({ jumper: 'jumper', courier: 'courier', riot: 'riotcop', mascot: 'teddy', crawler: 'baby' } as const)[kind as 'jumper'];
  if (own && folkReady(own)) return looksOf(own);
  const guises = guisesOf(kind, crew).filter((n) => folkReady(n));
  if (guises.length) return guises;
  if (kind === 'crawler') return [];
  if (kind === 'jumper') return ['ciwalker4', 'ciwalker5', 'ciwalker6'].filter((n) => looksOf('ciwalker').includes(n));
  if (kind === 'bloater') return folkReady('gasbag') ? looksOf('gasbag') : [];
  if (kind === 'matron') return folkReady('mother') ? looksOf('mother') : [];
  if (isLocal(kind) && (!crew || crew === 'town')) {
    const here = LOCALS[kind].filter((n) => folkReady(n));
    // Where there is but one of these runners, the older ones run along.
    if (kind === 'runner' && here.length === 1) { const men = looksOf('runner'); return [...men, ...here.flatMap((n) => men.map(() => n))]; }
    return here;
  }
  if (crew === 'town') return [];
  // The double wears what the player wears.
  if (kind === 'double') return looksOf('player');
  if (['fishmonger', 'drowned', 'diver'].includes(kind)) return looksOf(`do${kind}`);
  if (['strongman', 'clown', 'stilts', 'knives', 'balloons', 'folded'].includes(kind)) return looksOf(`pa${kind}`);
  return looksOf(`${crew === 'sewer' ? 'se' : crew === 'park' ? 'pa' : crew === 'zoo' ? 'zo' : crew === 'docks' ? 'do' : 'ci'}${kind}`).filter(() => crew || !['walker', 'runner', 'brute'].includes(kind));
}

/** A copy that shares geometry with its look but has its own material, for the hit flash. */
export function makeZombie(kind: ZombieId, rng: Rng, crew?: LevelDef['crew']): ZombieModel {
  if (isZoo(kind)) {
    if (!zooReady(kind)) return makeZombie('dog', rng);
    const zoo = new ZooBeast(kind, rng), none = new THREE.Object3D();
    return { root: zoo.root, material: zoo.material, zoo, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'gator' || kind === 'deer' || kind === 'rat') {
    const beast = new Beast(kind, rng), none = new THREE.Object3D();
    return { root: beast.root, material: beast.material, [kind]: beast, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'dog') {
    const dog = new Dog(rng, crew === 'city'), none = new THREE.Object3D();
    return { root: dog.root, material: dog.material, dog, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'crab') {
    const crab = new Crab(rng), none = new THREE.Object3D();
    return { root: crab.root, material: crab.material, crab, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'glutton') {
    const glutton = new Glutton(), none = new THREE.Object3D();
    return { root: glutton.root, material: glutton.material, glutton, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'ghoul') {
    if (!ghoulReady()) return makeZombie('brute', rng);
    const ghoul = new Ghoul(rng), none = new THREE.Object3D();
    return { root: ghoul.root, material: ghoul.material, ghoul, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  if (kind === 'tarman' && !(hasPeople && folkReady('tarman'))) return makeZombie('walker', rng, crew);
  if (kind === 'cackler' && !(hasPeople && folkReady('laugher'))) return makeZombie('walker', rng, crew);
  prepareZombies(rng);
  const dressed = hasPeople ? localsOf(kind, crew) : [], people = dressed.length ? dressed : hasPeople ? looksOf(kind) : [];
  if (people.length) {
    const person = new Person(people[Math.floor(rng() * people.length)], 0.8 + rng() * 0.2, 1 + Math.floor(rng() * 5000)), none = new THREE.Object3D();
    const lamp = person.at['tip.lamp'];
    // Some of the lamps on their hats still burn.
    if (lamp && rng() < 0.7) { const glow = new THREE.Mesh(LAMP, LIT); glow.position.copy(lamp).sub(person.at.head); person.bones.head.add(glow); }
    if (kind === 'cackler') for (const spot of EYES) { const eye = new THREE.Mesh(EYE, BLANK); eye.name = 'eye'; eye.scale.z = 0.45; eye.position.copy(spot); person.bones.head.add(eye); }
    return { root: person.root, material: person.material, person, torso: none, head: none, armL: none, armR: none, legL: none, legR: none };
  }
  const wear = outfits.get(kind);
  if (wear) {
    const { name, tint } = wear[Math.floor(rng() * wear.length)];
    const flesh = kind === 'matron' ? makeFlesh() : null, material = flesh?.material ?? makePaint(), body = makeBody(name, material, tint);
    // Soaked in their own bile. Weathering and torchlight would leave them grey.
    if (kind === 'bloater') material.color.setRGB(0.6, 1, 0.25);
    // The torch would bleach pale skin to chalk.
    if (kind === 'crawler') material.color.setRGB(0.6, 0.55, 0.46);
    return { ...body, body, material, sway: flesh?.sway };
  }
  const options = looks.get(kind)!, look = options[Math.floor(rng() * options.length)];
  const material = look.material.clone(), root = look.root.clone(true);
  root.traverse((o) => { if (o instanceof THREE.Mesh && o.material === look.material) o.material = material; });
  const part = (name: string) => root.getObjectByName(name) as THREE.Group;
  return { root, material, torso: part('torso'), head: part('head'), armL: part('armL'), armR: part('armR'), legL: part('legL'), legR: part('legR') };
}

/** Two shirt colours for each model. Those with a fixed outfit ignore it. */
function dress(kind: ZombieId, rng: Rng): void {
  if (outfits.has(kind)) return;
  const list = variants(kind).flatMap((name) => {
    const first = Math.floor(rng() * SHIRTS.length);
    return [0, 3].map((step) => ({ name, tint: SHIRTS[(first + step) % SHIRTS.length] }));
  });
  for (const { name, tint } of list) shapeOf(name, tint);
  outfits.set(kind, list);
}

function buildZombie(kind: ZombieId, rng: Rng): ZombieModel {
  const pick = (list: number[]) => list[Math.floor(rng() * list.length)];
  const material = makePaint();
  const skin = pick(SKINS), shirt = kind === 'runner' ? 0xa8322c : pick(SHIRTS), pants = pick(TROUSERS);
  const thin = kind === 'runner' ? 0.82 : 1;

  const face = (k: Kit, s: number) => k
    .glowBox(0.055 * s, 0.045 * s, 0.02, 0.07 * s, 0.18 * s, 0.146 * s, 0xffd84a)
    .glowBox(0.055 * s, 0.045 * s, 0.02, -0.07 * s, 0.18 * s, 0.146 * s, 0xffd84a)
    .box(0.16 * s, 0.07 * s, 0.03, 0, 0.06 * s, 0.14 * s, BLOOD);

  if (kind === 'brute') {
    const arm = () => new Kit().box(0.36, 0.5, 0.36, 0, -0.2, 0, skin).box(0.32, 0.5, 0.32, 0, -0.66, 0, skin).box(0.38, 0.26, 0.38, 0, -0.98, 0, BLOOD);
    const rig = assemble({
      torso: new Kit()
        .box(1.05, 0.9, 0.72, 0, 0.46, 0, 0x5b5348, {}, 1.12).box(0.9, 0.3, 0.76, 0, 0.12, 0.03, skin)
        .box(0.3, 0.4, 0.05, 0.2, 0.5, 0.4, BLOOD).box(0.9, 0.24, 0.5, 0, 0.98, -0.1, skin),
      head: face(new Kit().box(0.36, 0.36, 0.34, 0, 0.18, 0, skin).box(0.38, 0.1, 0.3, 0, 0.36, -0.03, 0x2a2620), 1.2),
      armL: arm(), armR: arm(),
      leg: () => new Kit().box(0.36, 0.46, 0.38, 0, -0.2, 0, pants).box(0.32, 0.4, 0.34, 0, -0.6, 0, pants).box(0.34, 0.14, 0.44, 0, -0.82, 0.05, 0x2a2622),
    }, { hip: 0.9, shoulder: 1.78, neck: 1.92, armX: 0.72, legX: 0.27 }, material);
    return { ...rig, material };
  }

  if (kind === 'crawler') {
    const pale = pick([0xa88a80, 0x9a8f88, 0xa07a76]);
    const limb = () => new Kit().box(0.06, 0.13, 0.06, 0, -0.06, 0, pale).box(0.05, 0.13, 0.05, 0, -0.18, 0, BLOOD);
    const rig = assemble({
      torso: new Kit().box(0.17, 0.26, 0.13, 0, 0.13, 0, pale).box(0.1, 0.1, 0.02, 0.02, 0.12, 0.07, BLOOD),
      head: face(new Kit().box(0.26, 0.25, 0.27, 0, 0.13, 0, pale), 0.8),
      armL: limb(), armR: limb(), leg: limb,
    }, { hip: 0.26, shoulder: 0.49, neck: 0.53, armX: 0.11, legX: 0.06 }, material);
    return { ...rig, material };
  }

  if (kind === 'bloater' || kind === 'matron') {
    const mother = kind === 'matron', green = pick(mother ? [0x9a7f76, 0x8a7680] : [0x6f9a34, 0x7fa03c, 0x5f8a3a]), boil = mother ? 0x7a2020 : 0xb8d040;
    const arm = () => new Kit().box(0.24, 0.36, 0.24, 0, -0.14, 0, green).box(0.2, 0.36, 0.2, 0, -0.46, 0, green).box(0.2, 0.16, 0.12, 0, -0.7, 0, BLOOD);
    const rig = assemble({
      torso: new Kit()
        .box(0.94, 0.62, 0.88, 0, 0.24, 0.12, mother ? GOWN : green).box(0.72, 0.3, 0.6, 0, 0.62, 0, mother ? GOWN : shirt)
        .glowBox(0.1, 0.1, 0.04, 0.24, 0.34, 0.57, boil).glowBox(0.08, 0.08, 0.04, -0.2, 0.14, 0.57, boil).glowBox(0.07, 0.07, 0.04, -0.3, 0.42, 0.57, boil)
        .box(0.24, 0.2, 0.03, 0.04, 0.16, 0.57, BLOOD),
      head: face(new Kit().box(0.34, 0.3, 0.3, 0, 0.14, 0, green).box(0.42, 0.14, 0.34, 0, 0, 0.03, green), 1.05),
      armL: arm(), armR: arm(),
      leg: () => new Kit().box(0.32, 0.42, 0.34, 0, -0.18, 0, mother ? GOWN : pants).box(0.26, 0.36, 0.28, 0, -0.55, 0, mother ? green : pants).box(0.24, 0.13, 0.34, 0, -0.8, 0.05, 0x26221f),
    }, { hip: 0.88, shoulder: 1.56, neck: 1.66, armX: 0.56, legX: 0.2 }, material);
    return { ...rig, material };
  }

  const arm = (bare: boolean) => new Kit()
    .box(0.16 * thin, 0.32, 0.17 * thin, 0, -0.12, 0, shirt).box(0.12 * thin, 0.36, 0.12 * thin, 0, -0.42, 0, bare ? skin : shirt).box(0.13, 0.16, 0.08, 0, -0.66, 0, rng() < 0.5 ? BLOOD : skin);
  const torso = new Kit()
    .box(0.5 * thin, 0.58, 0.28 * thin, 0, 0.31, 0, shirt).box(0.42 * thin, 0.12, 0.27 * thin, 0, 0.02, 0, pants)
    .box(0.18, 0.22, 0.03, 0.06, 0.34, 0.15 * thin, BLOOD).box(0.12, 0.14, 0.03, -0.13, 0.2, 0.15 * thin, skin);
  const head = face(new Kit().box(0.28, 0.32, 0.28, 0, 0.15, 0, skin), 1);
  if (rng() < 0.75) head.box(0.3, 0.1, 0.3, 0, 0.31, -0.01, pick([0x2a2320, 0x57452f, 0x6e6a62]));
  const rig = assemble({
    torso, head, armL: arm(true), armR: arm(rng() < 0.6),
    leg: () => new Kit().box(0.19 * thin, 0.42, 0.2 * thin, 0, -0.2, 0, pants).box(0.16 * thin, 0.36, 0.16 * thin, 0, -0.55, 0, pants).box(0.17, 0.13, 0.28, 0, -0.78, 0.05, 0x26221f),
  }, { hip: 0.86, shoulder: 1.4, neck: 1.46, armX: 0.32 * thin, legX: 0.13 }, material);
  return { ...rig, material };
}

export interface WeaponModel { /** Of the chainsaw: moves its chain on by so many metres and shakes it by 0 to 1. */ run?: (metres: number, rev: number) => void; /** Of a pistol that is loaded by hand. */ magazine?: Magazine; /** How far in front of the chest it is held. */ hold: number; root: THREE.Group; /** Distance from the grip to the end of the barrel. */ muzzle: number; /** Metres from the grip up to the middle of the barrel. */ up: number; /** The part that turns when it fires. */ barrels?: THREE.Object3D; /** The part that slides back when it fires, see `actionAt`. */ action?: THREE.Object3D; /** Metres to the side and up from where other guns are held. */ carry?: { x: number; y: number } }

/** Matches where each Blender barrel ends. */
const MUZZLE: Record<WeaponId, number> = { pistol: 0.32, shotgun: 0.84, smg: 0.52, rifle: 0.8, minigun: 0.92, flamethrower: 0.76, chainsaw: SAW_ENDS.muzzle };
/** Height of the axis the minigun's barrels turn about, over the grip. */
const AXIS = 0.06;
/** Long guns sit back against the shoulder. */
const HOLD: Record<WeaponId, number> = { pistol: 0.5, shotgun: 0.36, smg: 0.4, rifle: 0.36, minigun: 0.22, flamethrower: 0.26, chainsaw: 0.24 };

/** Carried at the hip. */
function makeMinigun(): Omit<WeaponModel, 'up'> & { up: number } {
  const modelled = hasModel('minigun'), k = new Kit(), b = new Kit();
  if (modelled) { k.model('minigun'); b.model('minigun.barrels'); } else {
    k.cyl(0.08, 0.08, 0.22, 0, AXIS, 0.16, 0x3a4048, { rx: Math.PI / 2 }).box(0.15, 0.2, 0.25, 0.13, -0.13, 0.17, 0x4d5638).box(0.05, 0.17, 0.06, 0, -0.08, -0.01, 0x22262b).box(0.03, 0.03, 0.24, 0, AXIS + 0.17, 0.23, 0x22262b);
    for (let i = 0; i < 6; i++) b.cyl(0.013, 0.013, 0.64, Math.cos((i * Math.PI) / 3) * 0.046, Math.sin((i * Math.PI) / 3) * 0.046, 0.6, 0x3a4048, { rx: Math.PI / 2 });
  }
  const root = k.build(), barrels = b.build();
  barrels.position.y = AXIS;
  root.add(barrels);
  return { root, barrels, muzzle: MUZZLE.minigun, hold: HOLD.minigun, up: AXIS, carry: { x: -0.06, y: -0.3 } };
}

/** Where the modelled guns are held: in front of the chest, to the side and up. The stocks of the long ones rest against the shoulder. */
const HELD: Record<WeaponId, { hold: number; carry?: { x: number; y: number } }> = {
  // At the end of straight arms, with the sights just under the eyes.
  pistol: { hold: 0.7, carry: { x: 0.015, y: 0.22 } }, shotgun: { hold: 0.43, carry: { x: -0.085, y: 0.11 } }, smg: { hold: 0.478, carry: { x: -0.085, y: 0.02 } }, rifle: { hold: 0.488, carry: { x: -0.09, y: 0.045 } },
  flamethrower: { hold: 0.387, carry: { x: -0.05, y: -0.03 } }, minigun: { hold: 0.155, carry: { x: -0.1, y: -0.3 } }, chainsaw: { hold: 0.2, carry: { x: -0.08, y: -0.24 } },
};

export function makeWeapon(id: WeaponId): WeaponModel {
  if (gunReady(id)) { const { muzzle, up } = GUN_ENDS[id]; return { ...makeGun(id), ...HELD[id], muzzle, up }; }
  return { up: 0.03, ...oldWeapon(id) };
}

/** Plainer guns for when the files of the good ones are missing. */
function oldWeapon(id: WeaponId): Omit<WeaponModel, 'up'> & { up?: number } {
  if (id === 'chainsaw') return { ...makeChainsaw(), ...SAW_ENDS, ...HELD.chainsaw };
  if (id === 'minigun') return makeMinigun();
  if (hasModels && hasModel(id)) return { root: new Kit().model(id).build(), muzzle: MUZZLE[id], hold: HOLD[id] };
  const hold = 0.5;
  const steel = 0x3a4048, black = 0x22262b, wood = 0x7a4a28;
  const k = new Kit();
  switch (id) {
    case 'pistol':
      k.box(0.08, 0.09, 0.36, 0, 0.05, 0.12, steel).box(0.07, 0.2, 0.09, 0, -0.06, 0, black).box(0.03, 0.03, 0.03, 0, 0.11, 0.27, 0xd8d8d8);
      return { hold, root: k.build(), muzzle: 0.32 };
    case 'shotgun':
      k.cyl(0.035, 0.035, 0.8, 0, 0.08, 0.42, steel, { rx: Math.PI / 2 }).cyl(0.03, 0.03, 0.6, 0, 0.01, 0.36, black, { rx: Math.PI / 2 })
        .box(0.1, 0.1, 0.24, 0, 0, 0.36, wood).box(0.09, 0.13, 0.3, 0, 0.03, 0, steel).box(0.08, 0.13, 0.36, 0, -0.04, -0.3, wood, { rx: 0.15 });
      return { hold, root: k.build(), muzzle: 0.84 };
    case 'smg':
      k.box(0.1, 0.13, 0.44, 0, 0.04, 0.1, black).cyl(0.03, 0.03, 0.2, 0, 0.05, 0.4, steel, { rx: Math.PI / 2 })
        .box(0.06, 0.3, 0.09, 0, -0.14, 0.18, steel).box(0.07, 0.17, 0.08, 0, -0.09, -0.06, black).box(0.05, 0.08, 0.24, 0, 0.02, -0.24, steel);
      return { hold, root: k.build(), muzzle: 0.52 };
    case 'flamethrower':
      k.box(0.08, 0.1, 0.28, 0, 0.045, 0.09, steel).cyl(0.02, 0.02, 0.52, 0, 0.055, 0.48, black, { rx: Math.PI / 2 }).cyl(0.036, 0.036, 0.08, 0, 0.055, 0.72, black, { rx: Math.PI / 2 })
        .cyl(0.06, 0.06, 0.3, 0, -0.055, 0.27, 0x7a1f16, { rx: Math.PI / 2 }).box(0.06, 0.16, 0.07, 0, -0.07, -0.02, black).box(0.05, 0.1, 0.04, 0, -0.03, 0.53, black);
      return { hold, root: k.build(), muzzle: 0.76 };
    case 'rifle':
      k.box(0.1, 0.14, 0.5, 0, 0.04, 0.08, 0x4d5638).cyl(0.026, 0.026, 0.46, 0, 0.06, 0.54, steel, { rx: Math.PI / 2 })
        .box(0.1, 0.1, 0.28, 0, 0.05, 0.4, 0x4d5638).box(0.06, 0.24, 0.12, 0, -0.12, 0.16, black, { rx: -0.2 })
        .box(0.08, 0.15, 0.32, 0, 0, -0.3, black).box(0.05, 0.07, 0.2, 0, 0.16, 0.06, black);
      return { hold, root: k.build(), muzzle: 0.8 };
  }
}
