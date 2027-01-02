import * as THREE from 'three';
import { BREEDS } from '../assets/beast';
import { picturesOf } from '../assets/breeds';
import { PACKS } from '../assets/zooanimals';
import { makeZombie, makePlayer, prepareZombies, makeWeapon, type PlayerModel, type WeaponModel, type ZombieModel } from '../assets/characters';
import { PORTS } from '../assets/casings';
import { ACTION, actionAt, ejectsAfter } from '../assets/guns';
import { groundAt, groundTime, KERB, makeGround } from '../assets/ground';
import { setNews, skyline, updateCity } from '../assets/city';
import { OPENING } from '../data/midtown';
import { makeHills } from '../assets/hills';
import { townLight, wires } from '../assets/town';
import { glow, makePaint, mergeModels, spill, textPlane, type Paint } from '../assets/kit';
import { hasModels } from '../assets/models';
import { heliReady, wreckFires, wreckInField } from '../assets/helicopter';
import { makeWoods, stirWoods, woodland } from '../assets/woods';
import type { Person } from '../assets/people';
import { nightSky, storey } from '../assets/surface';
import { makeGarage } from '../assets/garage';
import { makeNest, makeSewer, sewerLights, WATER, type Nest } from '../assets/sewer';
import { clutter, makeBuilding, makeAmmo, makeGate, makeItem, makeProp } from '../assets/props';
import type { Film, FilmStage } from './film/stage';
import { deckAt, footingAt, slopeAt, within, type BuildingDef, type LevelDef, type Ramp, type Rect } from '../data/level';
import { AILMENTS, ELEMENTS, ELEMENT_IDS } from '../data/elements';
import { explosive, nesting, PROPS, shocking, type ExplosiveId, type PropDef, type Surface } from '../data/props';
import { ITEMS } from '../data/pickups';
import { THROWABLES, THROWABLE_ORDER } from '../data/throwables';
import { WEAPONS, WEAPON_ORDER, type WeaponDef, type WeaponId } from '../data/weapons';
import { BROOD, KNOCKED_DOWN, ZOMBIES, type ZombieDef, type ZombieId } from '../data/zombies';
import { pace, type Ailing } from '../sim/ailments';
import { distanceTo } from '../sim/collision';
import { angleDelta, clamp, lerp, makeRng, rad } from '../sim/math';
import { makeExplosive, makePowerUnit, TERMINALS, Wrecks } from './wrecks';
import { Bolts, type Bolt } from './bolts';
import { BOSS_VIEW, BossStage } from './bossstage';
import { HAULER_ENTRANCE } from '../data/hauler';
import { LEAP } from '../data/ratking';
import { AttendantStage, PlainAttendant, type AttendantLook } from './attendantstage';
import { PlainPumper, PumperStage, sunk, type PumperLook } from './pumperstage';
import { denLift, PlainRatKing, RatStage } from './ratstage';
import type { RatKingLook } from './ratkinglook';
import type { AnchorLook } from './anchorlook';
import { AnchorStage, PlainAnchor, plainPlaza, type PlazaModel } from './anchorstage';
import { LionBody, lionReady } from './lion';
import { CaptainBody, captainReady } from './captain';
import { CaptainStage, PlainCaptain } from './captainstage';
import { PolarBody, polarReady } from './polar';
import { PlainLion, PlainPolar, PolarStage } from './polarstage';
import { plainBigTop, PlainElephant, PlainRingmaster, RingStage } from './ringstage';
import type { BigTopModel, ElephantLook, RingLook } from './ringlook';
import { FairStage, rideLamps } from './fairview';
import { ZooStage } from './zoostage';
import { zooLamps } from '../assets/zooworld';
import { dockLamps, makeTrap } from '../assets/docksworld';
import { DocksStage } from './docksstage';
import { Carny, isCarny, PARK_GAIT } from './carnies';
import { CRAB_HEIGHT, CrabBody, DOCK_GAIT, Docker, isDockFolk } from './dockers';
import { DEN_LIGHTS } from '../assets/ratden';
import { HaulerStage, PlainHauler, type HaulerLook } from './haulerstage';
import { Grip, seizeModel } from './seizure';
import { burns, live, parts, patchRadius, type GameEvent, type Pickup, type StreetObject, type World, type Zombie } from '../sim/world';
import { Acid } from './acid';
import { EnemyBars } from './bars';
import { PlayerBody, ROLL_SECONDS, ZombieBody, rollShare, tumble } from './acting';
import type { Footfall } from './stalk';
import { TIP } from './holds';
import { drillsOf } from './drills';
import { dropMagazine } from './pistol';
import { Effects, MARK, Marks } from './effects';
import { GHOUL_HEIGHT, GhoulBody } from './ghoul';
import { Roaches } from './roaches';
import { RAT_HEIGHT, RatBody } from './rat';
import { GLUTTON_HEIGHT, GluttonBody } from './glutton';
import { DOG_HEIGHT, DogBody, type BeastBody } from './hound';
import { GATOR_HEIGHT, GatorBody } from './reptile';
import { DEER_HEIGHT, DeerBody } from './stag';
import { ZOO_HEIGHT, zooBody } from './zoo';
import { climbOut, parkShare, watchNews } from './opening';
import { makeBag, makeBentBike, makeBike, makeBriefcase, makeBurntCart, makeCart, makeShield } from '../assets/citygear';
import { crawl } from './crawler';
import { Citizen, felled, GAIT, hugged, isCitizen, limp, Litter } from './citizens';
import { arrive, castOf, fightThrough, parade, keepPrograms, PATIENCE, Scout } from './rehearsal';
import { climbLadder, held, leapOver, wade } from './wading';
import { wakes } from './water';
import { CREEK } from '../data/woods';
import { WAKES, WRECK } from '../data/rescue';
import { Ragdoll } from './motion';
import { joinPlants, type Plants } from './plants';
import { TORCH_DECAY } from './lights';
import { sortShadows } from './shadows';
import { Throngs } from './throng';
import { Post, type Join } from './post';
import { Television } from './tv';
import { Rain } from './sprites';
import { makeThrowable, Throwing } from './throwing';

/** What lies under everything that can be picked up. */
const RING = new THREE.RingGeometry(0.66, 0.7, 48).rotateX(-Math.PI / 2), DISC = new THREE.CircleGeometry(1.8, 24).rotateX(-Math.PI / 2);

/** The body of the parking lot's boss. Loaded this way so the game also runs without it. */
const BODY = Object.values(import.meta.glob<new () => HaulerLook>('./hauler.ts', { eager: true, import: 'HaulerBody' }))[0];

/** The boss of the garage's roof, and how a common zombie climbs over its wall. */
const ATTENDANT_BODY = Object.values(import.meta.glob<new () => AttendantLook>('./attendant.ts', { eager: true, import: 'AttendantBody' }))[0];
/** The boss of the gas station, and how the player jumps into the hole he leaves: `k` from 0 to 1, from its edge to its middle. */
const PUMPER_BODY = Object.values(import.meta.glob<new () => PumperLook>('./pumper.ts', { eager: true, import: 'PumperBody' }))[0];
const ANCHOR_BODY = Object.values(import.meta.glob<new () => AnchorLook>('./anchor.ts', { eager: true, import: 'AnchorBody' }))[0];
const makePlaza = Object.values(import.meta.glob<() => PlazaModel>('../assets/plaza.ts', { eager: true, import: 'makePlaza' }))[0];
const RING_BODY = Object.values(import.meta.glob<new () => RingLook>('./ringmaster.ts', { eager: true, import: 'RingmasterBody' }))[0];
/** Each says whether its model is here. Without it the boxes stand in. */
const ready = (of: Record<string, () => boolean>) => Object.values(of).every((f) => f());
const RING_READY = import.meta.glob<() => boolean>('./ringmaster.ts', { eager: true, import: 'ringmasterReady' });
const ELEPHANT_READY = import.meta.glob<() => boolean>('./elephant.ts', { eager: true, import: 'elephantReady' });
const ELEPHANT_BODY = Object.values(import.meta.glob<new () => ElephantLook>('./elephant.ts', { eager: true, import: 'ElephantBody' }))[0];
const makeBigTop = Object.values(import.meta.glob<() => BigTopModel>('../assets/bigtop.ts', { eager: true, import: 'makeBigTop' }))[0];
const RATKING_BODY = Object.values(import.meta.glob<new () => RatKingLook>('./ratking.ts', { eager: true, import: 'RatKingBody' }))[0];
type Jump = (root: THREE.Object3D, person: Person, k: number, edge: Spot, middle: Spot) => void;
const jumpInto = Object.values(import.meta.glob<Jump>('./jumping.ts', { eager: true, import: 'jumpInto' }))[0];
type Climb = (root: THREE.Object3D, person: Person, climb: number, wallHeight: number, depth: number) => void;
const climbOver = Object.values(import.meta.glob<Climb>('./climbing.ts', { eager: true, import: 'climbOver' }))[0];
/** Metres the wall of the roof is high, and from its outer side to where somebody lands behind it. */
const WALL = { high: 1.02, deep: 1.2 };

/** The 3/4 view. Change these to reframe the whole game. */
/** Metres and degrees for the picture behind the main menu. */
const PORTRAIT = { distance: 5.2, height: 1.35, eye: 1.25, aside: 1.15, side: 32, sway: 7 };
export const CAMERA = { pitch: 54, fov: 34, distance: 22, lookAhead: 2.4 };
/** How far the camera looks down on the path into the park, in degrees. */
const PARK_PITCH = 9;
const GUN_HEIGHT = 1.28;
/** Seconds the arm takes to swing through a throw and come down again. */
const SWING = 0.4;
/** Share of the way to the landing marker that the view leans. */
const LEAN = 0.36;
const CORPSE_SECONDS = 9;
/** Crawlers die by the dozen, so they lie there for less long. */
const CRAWLER_CORPSE_SECONDS = 5;
const CRAWLER_HEIGHT = 0.25;
/** Drawn larger than life, or they are lost at this distance. */
const CRAWLER_SCALE = 1.2;
/** Puts the knees of the standing model on the ground, metres. */
const CRAWLING = -0.14;
/** Every light is paid for on every pixel, so only the nearest fires get one. */
const FIRE_LIGHTS = 2;
const LAMP_LIGHTS = 4;
const NIGHT = 0x06080d;
/** Metres. */
const SCENERY_BLOCK = 20;
/** Upper limit on pixels drawn, about 1440p. Bigger windows are scaled up from it. */
const MAX_PIXELS = 2560 * 1440;

const TORCH = 210;
const MOON = 1.6;
/** Brighter and bluer over the woods, where no lamp helps. */
const WOODS_MOON = 2.7;
/** What little there is to see by in the sewers, besides lamps. */
const SEWER_MOON = 0.5;
/** Metres from the foot of a ramp to where the picture is cut between its floors, and how far the cut comes to meet whoever climbs, so that it is off screen at both ends. */
const CUT = 8.9, CUT_MOVES = 3.3;
/** What ice and acid turn a body toward. */
const FROST = new THREE.Color(0.5, 0.85, 1.35);
const SOUR = new THREE.Color(0.55, 0.8, 0.12);

interface Spot { x: number; z: number }
/** Metres above the ground at which the bars of an enemy stand, for those of another height than a walker. */
/** Whose steps are heard and raise dust, and how heavy they are. A mascot walks on foam. */
const TREADS: Partial<Record<ZombieId, number>> = { brute: 1, diver: 1, strongman: 1.25 };
const TALL: Partial<Record<ZombieId, number>> = { brute: 2.5, matron: 2.15, crawler: 0.7, dog: 1.15, gator: 0.95, deer: 1.75, ghoul: 2.6, glutton: 2.35, rat: 0.7, roaches: 0.5, strongman: 2.5, stilts: 3.9, clowncar: 1.9, clown: 1.68, lion: 2.1, hyena: 1.75, chimp: 1.7, rhino: 2.6, python: 1.5, vulture: 1.3, penguin: 1.25, crab: 0.6, diver: 2.4 };
/** How high each low kind is hit. */
const LOW: Partial<Record<ZombieId, number>> = { crawler: CRAWLER_HEIGHT, dog: DOG_HEIGHT, gator: GATOR_HEIGHT, deer: DEER_HEIGHT, ghoul: GHOUL_HEIGHT, glutton: GLUTTON_HEIGHT, rat: RAT_HEIGHT, roaches: 0.08, crab: CRAB_HEIGHT, ...ZOO_HEIGHT };
interface ZombieView { model: ZombieModel; /** What the dead of the city center do besides, and what they carry. */ city?: Citizen | Carny | Docker; /** Made for one that rides the carousel. */ rides?: boolean; body?: ZombieBody; hound?: BeastBody; /** How plainly its wake shows while it swims under water, 0 to 1. */ wake?: number; /** Time and way since it was last posed. */ late: number; moved: number; stride: number; flash: number; lastX: number; lastZ: number; thrown: boolean; /** How fast its fat is swinging. */ swing: THREE.Vector3; /** Only used by those without a body class. */ grip?: Grip }
interface Corpse { model: ZombieModel; hound?: BeastBody; fall?: Ragdoll; bled?: boolean; crawler: boolean; age: number; vx: number; vz: number; spin: number }

/** What the tar man bleeds. */
const TAR = 0x08080a;
/** Seconds it takes to hit the ground, and to get up again at the end. */
const FALLS = 0.28, RISES = 0.6;
/** How flat a zombie lies that was knocked down: 0 on its feet, 1 on its back. */
function floored(z: Zombie): number {
  const lain = KNOCKED_DOWN - z.timer, up = clamp(z.timer / RISES, 0, 1);
  return Math.min(clamp(lain / FALLS, 0, 1) ** 2, up * up * (3 - 2 * up));
}
/** Tips a body over backward, so that its middle stays where the zombie is. */
function layDown(root: THREE.Object3D, flat: number, heading: number): void {
  const along = Math.sin(flat * Math.PI / 2) * 0.85 * root.scale.y;
  root.rotation.x = -flat * 1.5;
  root.position.x += Math.sin(heading) * along; root.position.z += Math.cos(heading) * along;
  root.position.y += flat * 0.13;
}

/** Draws a World. It reads the simulation and never changes it. */
/** One of the dead in the gallery. */
export interface Exhibited { root: THREE.Object3D; tall: number; pose(dt: number): void; /** Dies, thrown over toward `heading`. */ fall(heading: number, push: number): void; remove(): void }

export class SceneView {
  readonly renderer: THREE.WebGLRenderer;
  /** Share of full resolution to draw at, 1 = sharpest. */
  private quality = 1;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 120);
  private readonly focus = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly moon = new THREE.DirectionalLight(0xa9bbd8, MOON);
  private readonly torch = new THREE.SpotLight(0xfff0d6, TORCH, 32, 0.52, 0.55, TORCH_DECAY);
  private readonly fires: { x: number; y: number; z: number; size?: number; /** Its flames are part of the forest. */ drawn?: true; /** How much black smoke stands over it. */ smoke?: number }[] = [];
  private readonly fireLights: THREE.PointLight[] = [];
  /** Where each street lamp hangs, and which of them are failing. */
  private readonly lamps: (Spot & { y: number; failing: boolean; /** On a pillar in the garage: whiter, and nearer the ground. */ cold?: true; color?: number; power?: number; /** Shines there, this far and wide. */ to?: Spot; far?: number; wide?: number; out?: () => boolean })[] = [];
  private readonly lampLights: THREE.SpotLight[] = [];
  private readonly patrolCars: Spot[] = [];
  /** Torchlight thrown back off the ground, so the player never vanishes into the dark. */
  private readonly bounce = new THREE.PointLight(0xffe6c4, 7, 5.5, 1.4);
  private readonly beacon = new THREE.PointLight(0xff2010, 0, 15, 1.3);
  private readonly buildings: { def: BuildingDef; material: Paint; group: THREE.Group }[] = [];
  private readonly player: PlayerModel;
  private readonly hero?: PlayerBody;
  private heroFalls?: Ragdoll;
  private readonly weapons = {} as Record<WeaponId, WeaponModel>;
  private readonly laser: THREE.Mesh; private readonly laserEnd = new THREE.Vector3();
  private readonly dynamic = new THREE.Group();
  private readonly zombies = new Map<number, ZombieView>();
  private readonly pickups = new Map<number, THREE.Group>();
  private corpses: Corpse[] = [];
  private readonly litter = new Litter(this.dynamic, (x, z) => this.floor(x, z));
  private readonly scenery: THREE.Group[] = [];
  /** Scenery colours from before anything was charred, for the next run. */
  private readonly unburnt: { colors: THREE.BufferAttribute; from: number; was: Float32Array }[] = [];
  private readonly plain = new WeakMap<THREE.Material, THREE.Color>();
  private readonly effects: Effects;
  private readonly acid: Acid;
  private readonly throwing: Throwing;
  private readonly wrecks: Wrecks;
  /** Whatever can explode and has not. */
  private readonly barrels = new Map<number, THREE.Object3D>();
  /** `gone` counts the seconds since it was destroyed. */
  /** They are light enough to run on filthy water. */
  private roaches?: Roaches;
  private readonly nests = new Map<number, { nest: Nest; gone: number }>();
  private readonly bolts: Bolts;
  /** The bridge of a boss, and the boss. */
  private readonly boss: BossStage;
  /** The parking lot of another, and that one. */
  private readonly hauler: HaulerStage;
  private readonly attendant: AttendantStage;
  private readonly pumper: PumperStage;
  private readonly ratking: RatStage;
  private readonly anchor: AnchorStage;
  private readonly ring: RingStage;
  private readonly polar: PolarStage;
  private readonly captain: CaptainStage;
  private readonly fair: FairStage;
  readonly zoo: ZooStage;
  readonly docks: DocksStage;
  /** Bolts that jumped to a body a moment ago, and the last discharge of units that blew up. */
  private leaps: { from: THREE.Vector3; victim: number; x: number; z: number; age: number }[] = [];
  private discharges: { x: number; z: number; radius: number; age: number }[] = [];
  /** How ready the player is to throw, 0 to 1, and seconds left of the swing. */
  private aimed = 0;
  private swing = 0;
  private readonly post: Post;
  readonly tv: Television;
  /** Health and ailments above the enemies. */
  readonly bars: EnemyBars;
  private readonly rain: Rain;
  private readonly rng = makeRng(77);
  /** Heavy feet that came down since somebody last emptied this. */
  readonly footfalls: Footfall[] = [];
  private pain = 0;
  private shake = 0;
  private kick = 0;
  /** Seconds since the last shot. */
  private since = 9;
  /** Empty cases that are still in the gun. */
  private spent = 0;
  private stride = 0;
  private legTurn = 0;
  private deadFor = 0;
  /** The dodge roll being shown: seconds since it began, and which way it goes. It outlasts the real one by the moment it takes to get up. */
  private roll: { age: number; heading: number; landed: boolean } | null = null;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, private world: World) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // post.ts develops the picture itself.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const haze = new THREE.Color(NIGHT);
    this.scene.background = haze;
    this.scene.fog = new THREE.Fog(haze, 34, 70);
    this.scene.add(new THREE.HemisphereLight(0x64779a, 0x1c1713, hasModels ? 1.55 : 0.9), this.beacon, this.bounce);
    if (hasModels) {
      this.scene.environment = nightSky(this.renderer);
      this.scene.environmentIntensity = 0.55;
    }
    // Things caught in the torch throw long shadows. Its own bearer is too near to count.
    this.torch.castShadow = true;
    this.torch.shadow.mapSize.set(1024, 1024);
    this.torch.shadow.camera.near = 1.5;
    this.torch.shadow.bias = -0.002;
    this.torch.shadow.normalBias = 0.03;
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const s = this.moon.shadow.camera;
    s.left = -26; s.right = 26; s.top = 24; s.bottom = -24; s.near = 1; s.far = 80;
    this.moon.shadow.bias = -0.0008;
    this.moon.shadow.normalBias = 0.04;
    this.scene.add(this.moon, this.moon.target, this.torch, this.torch.target);
    this.scene.onBeforeRender = (_renderer, _scene, camera) => { if (!this.within++) this.gatherFor(camera); };
    this.scene.onAfterRender = () => { this.within--; };

    this.post = new Post(this.renderer, this.torch);
    this.tv = new Television(this.renderer);
    this.bars = new EnemyBars(this.renderer, this.camera);
    this.rain = new Rain(this.scene);
    this.buildStreet();
    this.throngs.prepare();
    this.player = makePlayer();
    if (this.player.person) this.hero = new PlayerBody(this.player.person);
    this.scene.add(this.player.root, this.dynamic);
    // These two never move. If they were to say every frame that they might have, everything in them would be put in its place again.
    this.scene.matrixAutoUpdate = this.dynamic.matrixAutoUpdate = false;
    for (const id of WEAPON_ORDER) {
      this.weapons[id] = makeWeapon(id);
      this.player.hand.add(this.weapons[id].root);
    }
    this.laser = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.scene.add(this.laser);
    const floor = (x: number, z: number) => this.floor(x, z), base = (x: number, z: number) => this.base(x, z), slope = (x: number, z: number) => slopeAt(this.world.level, x, z);
    const bare = new Set(this.scene.children);
    this.effects = new Effects(this.scene, floor, base, slope);
    this.effectParts = this.scene.children.filter((o) => !bare.has(o));
    this.acid = new Acid(this.scene, floor, slope);
    this.throwing = new Throwing(this.scene, floor, base, slope);
    this.wrecks = new Wrecks(this.scene, floor, base);
    this.bolts = new Bolts(this.scene);
    this.boss = new BossStage(this.scene, this.effects, this.fires);
    this.hauler = new HaulerStage(this.scene, this.effects, () => new (BODY && hasModels ? BODY : PlainHauler)());
    this.attendant = new AttendantStage(this.scene, this.effects, base, () => new (ATTENDANT_BODY && hasModels ? ATTENDANT_BODY : PlainAttendant)());
    this.pumper = new PumperStage(this.scene, this.effects, floor, () => new (PUMPER_BODY && hasModels ? PUMPER_BODY : PlainPumper)(), (over) => this.wrecks.hollow(over));
    this.ratking = new RatStage(this.scene, this.effects, () => new (RATKING_BODY && hasModels ? RATKING_BODY : PlainRatKing)());
    this.anchor = new AnchorStage(this.scene, this.effects, floor, () => new (ANCHOR_BODY && hasModels ? ANCHOR_BODY : PlainAnchor)(), makePlaza ?? plainPlaza);
    this.ring = new RingStage(this.scene, this.effects, () => new (RING_BODY && ready(RING_READY) ? RING_BODY : PlainRingmaster)(), () => new (ELEPHANT_BODY && ready(ELEPHANT_READY) ? ELEPHANT_BODY : PlainElephant)(), makeBigTop ?? plainBigTop);
    this.fair = new FairStage(this.scene, this.effects, floor, this.player.root);
    this.zoo = new ZooStage(this.scene, this.effects, floor);
    this.docks = new DocksStage(this.scene, this.effects, floor);
    this.captain = new CaptainStage(this.scene, this.effects, (x, z) => groundAt(this.world.level, x, z), () => new (captainReady() ? CaptainBody : PlainCaptain)(), () => this.docks.boat);
    this.polar = new PolarStage(this.scene, this.camera, this.effects, (x, z) => groundAt(this.world.level, x, z), () => new (polarReady() ? PolarBody : PlainPolar)(), () => new (lionReady() ? LionBody : PlainLion)(), () => this.zoo.train);
    prepareZombies(this.rng);
    this.resize();
    this.reset(world);
  }

  /** A film that is on instead of the street, and the ground it plays on. */
  film: Film | null = null;
  /** The picture of a film is this many times as wide as high. The page is black above and below it. */
  private wide = 0;
  private wreck: ReturnType<typeof wreckInField> | null = null;
  frameFor(film: boolean): void { this.wide = film ? 2.39 : 0; this.resize(); }
  /** Seconds since the player came to beside the wreck, see WAKES. The view starts at the ground beside them and rises to where it always is. */
  waking: number | null = null;
  private filmFloor: ((x: number, z: number) => number) | null = null;
  private readonly effectParts: THREE.Object3D[];
  /** Lends a film everything it is drawn with. */
  lend(): FilmStage {
    const { renderer, scene, post, torch, moon, beacon, bounce, lampLights, fireLights, effects, effectParts, player, hero, weapons } = this;
    return { renderer, scene, post, torch, moon, beacon, bounce, lampLights, fireLights, effects, effectParts, street: this.street, player, hero, weapons, level: this.world.level, lamps: this.lamps, fires: this.fires, weapon: this.world.weapon.id, floorIs: (f) => { this.filmFloor = f; } };
  }

  private floor(x: number, z: number): number { return this.filmFloor?.(x, z) ?? this.stand(x, z) + sunk(this.world, x, z); }
  /** The same without the hole the end of a boss leaves, which is jumped into. */
  private stand(x: number, z: number): number { return groundAt(this.world.level, x, z) + denLift(this.world, x, z) + (this.world.voyage?.rise(x, z) ?? 0); }
  /** Height of the storey a spot is on: 0 in the street, kerbs left out. */
  private base(x: number, z: number): number { return this.filmFloor?.(x, z) ?? footingAt(this.world.level, x, z) + denLift(this.world, x, z); }

  /** The same for a spot in front of the player, who may be looking off a ramp onto the floor at its other end. */
  private baseAhead(x: number, z: number): number {
    const { ramp: r } = this, there = !r ? 0 : z > r.z1 ? Math.min(0, r.copy) : z < r.z0 ? Math.max(0, r.copy) : 0;
    return this.base(x + there, z);
  }

  /** Everything that belongs to one level, so another can take its place. */
  private street: THREE.Object3D[] = [];

  private clearStreet(): void {
    this.scene.remove(...this.street);
    // Shapes used elsewhere as well are simply sent to the graphics card again.
    for (const o of this.street) o.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      c.geometry.dispose();
      (c.userData.own as THREE.Texture | undefined)?.dispose();
      // Signs are painted for one street. Whatever else is painted keeps its picture and goes back up when needed.
      const { map } = c.material as THREE.MeshStandardMaterial;
      if (map instanceof THREE.CanvasTexture) map.dispose();
    });
    for (const list of [this.buildings, this.lamps, this.fires, this.patrolCars, this.scenery, this.fireLights, this.lampLights]) list.length = 0;
  }

  private buildStreet(): void {
    const { level } = this.world, rng = makeRng(5), before = new Set(this.scene.children);
    const { storeys } = level;
    storey.value = storeys ? storeys.decks[1].y - storeys.decks[0].y : 0;
    this.rain.shelter(level.sewer ? [{ x0: level.bounds.x0 - 40, z0: level.bounds.z0 - 40, x1: level.bounds.x1 + 40, z1: level.bounds.z1 + 40 }] : storeys?.decks.filter((d) => !d.open) ?? []);
    (this.scene.background as THREE.Color).setHex(level.sewer ? 0x000000 : NIGHT); this.scene.fog!.color.copy(this.scene.background as THREE.Color);
    if (level.woods && hasModels) {
      const { objects, fires } = makeWoods(level, rng);
      this.scene.add(...objects);
      this.fires.push(...fires);
      if (heliReady() && level.props.some((p) => p.prop === 'heliwreck')) {
        this.wreck = wreckInField();
        this.scene.add(this.wreck.root);
      }
      if (level.props.some((p) => p.prop === 'heliwreck')) this.fires.push(...wreckFires().map((f, i) => ({ ...f, drawn: true as const, smoke: i < 2 ? f.size : 0 })));
    } else if (level.sewer) {
      this.scene.add(...makeSewer(level, rng));
      this.lamps.push(...sewerLights(level));
      const { den } = level;
      if (den) this.lamps.push(...DEN_LIGHTS.map((l) => ({ ...l, x: l.x + den.x, z: l.z + den.z })));
    } else this.scene.add(makeGround(level, rng), ...makeHills(level, rng, KERB));
    if (level.crew === 'city') this.scene.add(skyline());
    if (storeys) {
      this.scene.add(...makeGarage(level, rng));
      for (const l of storeys.lights) { const turn = rad(l.turn); this.lamps.push({ x: l.x + Math.sin(turn) * 0.7, y: this.base(l.x, l.z) + 2.7, z: l.z + Math.cos(turn) * 0.7, failing: !!l.failing, cold: true }); }
    }
    for (const def of level.buildings) {
      const material = makePaint();
      const group = makeBuilding(def, rng, material);
      group.position.set((def.x0 + def.x1) / 2, 0, (def.z0 + def.z1) / 2);
      this.scene.add(group);
      this.buildings.push({ def, material, group });
      const light = townLight(def);
      if (light) this.lamps.push({ ...light, y: this.base(light.x, light.z) + light.y });
    }
    this.lamps.push(...rideLamps(level), ...zooLamps(level), ...dockLamps(level));
    if (level.docks) this.lamps.push(...this.docks.lamps);
    if ('reach' in level.goal && level.goal.gate) this.scene.add(makeGate(level.goal.gate, (x, z) => this.floor(x, z)));
    const scenery: THREE.Object3D[] = level.sewer ? [] : [...clutter(level, rng), ...wires(level)];
    for (const p of level.props) {
      if (explosive(p.prop) || nesting(p.prop) || woodland(level, p.prop) || (heliReady() && (p.prop === 'heliwreck' || p.prop === 'helitail'))) continue; // The first come and go, see updateObjects. The others stand in the forest already.
      const model = makeProp(p.prop, rng);
      model.position.set(p.x, this.floor(p.x, p.z), p.z);
      const lampTurn = p.rot ?? 0;
      model.rotation.y = rad(p.rot ?? 0);
      // What was put together from several things stands with some on the road and some on the pavement.
      if (model.userData.pieces) { model.updateMatrixWorld(true); for (const c of model.children) { const at = c.getWorldPosition(new THREE.Vector3()); c.position.y += this.floor(at.x, at.z) - model.position.y; } }
      scenery.push(model);
      if (p.prop === 'lamp') {
        const x = p.x + Math.sin(rad(lampTurn)) * 1.4, z = p.z + Math.cos(rad(lampTurn)) * 1.4;
        this.lamps.push({ x, y: this.base(x, z) + 4.8, z, failing: this.lamps.length % 4 === 1 });
      }
      const { fires = [], beacon }: PropDef = PROPS[p.prop], turn = rad(p.rot ?? 0);
      for (const [fx, y, fz] of fires) this.fires.push({ x: p.x + fx * Math.cos(turn) + fz * Math.sin(turn), y, z: p.z - fx * Math.sin(turn) + fz * Math.cos(turn), size: fires.length > 1 ? 1.6 : undefined });
      if (beacon) this.patrolCars.push({ x: p.x, z: p.z });
    }
    // One merged group per block of street, so whole blocks off screen are skipped.
    const blocks = new Map<string, THREE.Object3D[]>();
    for (const model of scenery) {
      const key = `${Math.floor(model.position.x / SCENERY_BLOCK)},${Math.floor(model.position.z / SCENERY_BLOCK)}`;
      blocks.set(key, [...(blocks.get(key) ?? []), model]);
    }
    for (const models of blocks.values()) { const block = mergeModels(models); this.scenery.push(block); this.scene.add(block); }
    for (let i = 0; i < FIRE_LIGHTS; i++) {
      const light = new THREE.PointLight(0xff8a3a, 0, 11, 1.6);
      this.fireLights.push(light);
      this.scene.add(light);
    }
    for (let i = 0; i < LAMP_LIGHTS; i++) {
      const light = new THREE.SpotLight(0xffb066, 0, 12, 1.05, 0.9, 1.2);
      this.lampLights.push(light);
      this.scene.add(light, light.target);
    }
    this.oldBlood(rng);
    this.joinPlants();
    // The street never changes, so skip recomputing its matrices.
    this.scene.updateMatrixWorld();
    this.street = this.scene.children.filter((o) => !before.has(o));
    for (const o of this.street) if (o instanceof THREE.Group) o.traverse((c) => { c.matrixAutoUpdate = false; });
    this.unsent = true;
  }

  private plants: Plants[] = [];
  /** Everything that grows in the level is drawn in a few large groups, see plants.ts. */
  private joinPlants(): void {
    const old = this.plants;
    this.plants = [...old.filter((p) => p.within(this.scene)), ...joinPlants(this.scene)];
    for (const p of old) if (!this.plants.includes(p)) p.dispose();
  }
  /** Called for every picture that is taken of the street, when its camera is in place. */
  /** Pictures under way. A mirror takes one of its own in the middle of another, and must leave the lists of that one alone. */
  private within = 0;
  private gatherFor(camera: THREE.Camera): void {
    const { moon, torch } = this;
    moon.shadow.updateMatrices(moon); torch.shadow.updateMatrices(torch);
    for (const p of this.plants) p.show(camera, [moon, torch]);
    this.throngs.show(this.people(), camera, [moon, torch]);
  }
  /** The dead that are people, standing or fallen. They are drawn together, see throng.ts. */
  private readonly throngs = new Throngs(this.scene);
  private *people(): Generator<Person> {
    for (const { model } of this.zombies.values()) if (model.person) yield model.person;
    for (const { model } of this.corpses) if (model.person) yield model.person;
  }

  /** While `yes`, plants and people are drawn even where none is in sight. */
  private showKinds(yes: boolean): void { this.throngs.whole = yes; for (const p of this.plants) p.whole = yes; }
  /** Whether the graphics card may not have all of the street yet. */
  private unsent = true;
  /** Draws the first picture of a level, and hands the graphics card all that stands in it. Otherwise each block would be sent, and hold up the game, when it first comes into sight. */
  private sendAll(picture: () => void): void {
    this.unsent = false;
    const all: THREE.Object3D[] = [];
    // Whatever is not left out for being off screen is drawn, and so sent.
    this.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && o.frustumCulled) { o.frustumCulled = false; all.push(o); } });
    this.showKinds(true);
    try { picture(); } finally { for (const o of all) o.frustumCulled = true; this.showKinds(false); }
  }

  /** What the first days of the outbreak left on the street. */
  private oldBlood(rng: () => number): void {
    const { level } = this.world, places = [...level.roads, ...level.sidewalks, ...(level.fair ? level.lots.slice(0, -1) : level.zoo ? level.lots : []), ...(level.storeys?.decks ?? []), ...(level.storeys?.decks ?? [])], many = Math.round(places.length * 7.67), marks = new Marks(this.scene, (x, z) => this.floor(x, z), many * 4 + 6);
    const pick = (list: readonly number[]) => list[Math.floor(rng() * list.length)];
    for (let i = 0; i < many; i++) {
      const r = places[i % places.length], x = lerp(r.x0, r.x1, rng()), z = lerp(r.z0, r.z1, rng()), size = 0.35 + rng() * 0.7, way = rng() * 6.28;
      marks.add(pick(i % 3 ? MARK.splat : MARK.pool), x, 0, z, size, way, 0, 3);
      // Someone was dragged off, or crawled.
      if (i % 4 === 0) for (let d = 0.5; d < 2 + rng() * 3; d += 0.55) marks.add(pick(MARK.spray), x + Math.cos(way) * d, 0, z - Math.sin(way) * d, 0.24 + rng() * 0.14, way, 0, 3);
    }
    marks.update(0);
  }

  private lives(kind: ZombieId): boolean { const { sends, zombies } = this.world.level; return !!sends?.[kind] || zombies.some((z) => z.zombie === kind); }
  /** Animals differ by chance in breed and coat. Sends every picture that one of this level may wear, so that none is sent when it runs into sight. */
  private sendCoats(): void {
    const { world } = this, packs: Partial<Record<ZombieId, readonly string[]>> = { ...BREEDS, ...PACKS, dog: world.level.crew === 'city' ? ['policedog'] : ['dog'] };
    for (const kind of castOf(world)) for (const id of packs[kind] ?? []) for (const t of picturesOf(id)) this.renderer.initTexture(t);
  }
  /** Whether this level has some that the street behind the menu has not, so that warmUp() is worth its time. */
  strangers(): boolean { return this.lives('gator') || this.lives('deer'); }

  /** Compiles every material before play, including see-through walls, so none does it mid fight. */
  async warmUp(progress: (share: number) => Promise<void>): Promise<void> {
    const material = this.buildings[0]?.material ?? makePaint();
    // Matrons have a shader to themselves. This one's material is never disposed of, because the last one to go takes the shader with it.
    const matron = makeZombie('matron', this.rng);
    const dog = makeZombie('dog', this.rng); // And so do dogs.
    const crawler = makeZombie('crawler', this.rng);
    const rare = [matron.root, dog.root, crawler.root];
    // Their pictures go to the graphics card as well.
    for (const kind of ['gator', 'deer'] as const) if (this.lives(kind)) rare.push(makeZombie(kind, this.rng).root);
    if (this.world?.level.crew === 'sewer') rare.push(...(['ghoul', 'glutton', 'rat'] as const).map((k) => makeZombie(k, this.rng).root));
    if (this.world?.level.crew === 'city') {
      rare.push(...(['courier', 'riot', 'mascot', 'vendor'] as const).map((k) => makeZombie(k, this.rng).root), makeZombie('dog', this.rng, 'city').root);
      rare.push(...[makeBike(), makeBentBike(), makeShield(), makeCart(true), makeBurntCart(), makeBag(1), makeBriefcase()].map((o) => ('group' in o ? o.group : o)));
    }
    rare.forEach((o, i) => o.position.set(this.focus.x + (i % 6) * 2 - 4, this.focus.y, this.focus.z - Math.floor(i / 6) * 1.5));
    this.scene.add(...rare);
    this.renderer.setRenderTarget(this.post.target);
    this.renderer.compile(this.scene, this.camera);
    material.transparent = true;
    this.renderer.compile(this.scene, this.camera);
    material.transparent = false;
    material.needsUpdate = true;
    this.post.ask(); this.tv.ask();
    // The graphics driver works on them all at once, away from the page. Older ones cannot say how far they are, and make the page wait below.
    const shaders = this.renderer.extensions.has('KHR_parallel_shader_compile') ? [...(this.renderer.info.programs ?? [])] as unknown as { program?: unknown; isReady(): boolean }[] : [];
    for (let ready = 0, since = performance.now(); ready < shaders.length;) {
      this.renderer.getContext().flush();
      await new Promise((done) => setTimeout(done, 30));
      const before = ready;
      ready = shaders.filter((s) => !s.program || s.isReady()).length;
      if (ready > before) since = performance.now(); else if (performance.now() - since > PATIENCE) break;
      if (ready < shaders.length) void progress(ready / shaders.length);
    }
    await progress(1);
    this.renderer.setRenderTarget(this.post.target);
    // One real picture, because compiling alone leaves out what shadows need.
    this.updateCamera(0);
    this.renderer.render(this.scene, this.camera);
    this.post.warmUp();
    this.scene.remove(...rare);
    this.renderer.setRenderTarget(null);
  }

  /** Takes the place of the picture during the first round of a rehearsal. */
  private instead: (() => void) | null = null;
  /**
   * Shows everyone in a level and fights its boss before play, see rehearsal.ts: first without pictures, to learn all that will be shown and let the driver
   * work on it side by side, and then again with only the pictures that show something new. The view needs a reset() after.
   */
  async rehearse(make: (atBoss: boolean) => World): Promise<void> {
    const { film } = this, scout = new Scout(this.renderer, this.scene, this.camera), due = new Set<number>();
    let pause = 0;
    // The page stays alive meanwhile.
    const breathe = async () => { if (performance.now() > pause) { await new Promise((done) => setTimeout(done)); pause = performance.now() + 100; } };
    const round = async (each: (at: number) => (() => void) | null) => {
      let at = 0;
      this.portrait = false;
      for (const play of [arrive, parade, fightThrough]) {
        const world = make(play === fightThrough);
        this.reset(world);
        try {
          for (const dt of play(world)) { this.handle(world.drainEvents()); this.instead = each(at++); this.render(dt, false); await breathe(); }
        } catch (error) {
          // The boss matters more than the way in, or someone in the street who cannot be drawn.
          if (play === fightThrough) throw error;
          console.error('Not all of the level could be shown', error);
        }
      }
    };
    this.film = null;
    try {
      this.instead = () => {};
      await round((at) => () => { this.renderer.setRenderTarget(this.post.target); this.scene.updateMatrixWorld(); this.camera.updateMatrixWorld(); this.showKinds(!at); this.gatherFor(this.camera); if (scout.look()) due.add(at); this.renderer.setRenderTarget(null); });
      await scout.ready();
      this.sendCoats(); scout.send();
      this.instead = null;
      // What came between two pictures may be in sight only in the later one.
      await round((at) => (due.has(at) || due.has(at - 1) ? null : () => {}));
      keepPrograms(this.renderer);
    } finally { this.instead = null; this.film = film; this.showKinds(false); }
  }

  /** Points the view at a fresh World after a restart. */
  reset(world: World): void {
    const moved = world.level !== this.world.level;
    this.world = world;
    if (moved) { this.clearStreet(); this.buildStreet(); }
    this.dynamic.clear();
    this.litter.clear();
    this.zombies.clear();
    this.pickups.clear();
    this.corpses = [];
    // The last one first, as two may overlap.
    for (const { colors, from, was } of this.unburnt.reverse()) { (colors.array as Float32Array).set(was, from); colors.clearUpdateRanges(); colors.needsUpdate = true; }
    this.unburnt.length = 0;
    this.effects.clear();
    this.acid.clear();
    this.throwing.clear();
    this.wrecks.clear();
    this.leaps = []; this.discharges = [];
    this.barrels.clear(); this.nests.clear(); this.roaches?.clear();
    this.aimed = this.swing = 0;
    this.inHand = null;
    this.roll = null;
    this.deadFor = this.shake = this.kick = this.pain = this.post.slow = 0;
    this.player.root.rotation.set(0, 0, 0);
    this.heroFalls = undefined;
    this.focus.set(world.player.x, this.base(world.player.x, world.player.z), world.player.z);
    this.boss.reset(world);
    this.hauler.reset(world);
    this.attendant.reset(world);
    this.pumper.reset(world);
    this.ratking.reset(world);
    this.anchor.reset(world);
    this.ring.reset(world);
    this.fair.reset(world);
    this.zoo.reset(world);
    this.docks.reset(world);
    this.polar.reset(world);
    this.captain.reset(world);
    // The zoo brings its own.
    this.joinPlants();
    this.throngs.prepare();
    for (const t of this.anchor.towers()) this.lamps.push({ ...t, failing: false });
    sortShadows(this.scene);
    this.readyBoss();
    this.lean = 0;
    this.shade = this.indoors();
    this.moon.intensity = this.moonlight * (1 - 0.6 * this.shade);
  }

  /** Draws the boss once while the level loads, or the game would stop for a moment as it comes. */
  private readyBoss(): void {
    const rare = [...this.boss.rare(), ...this.hauler.rare(), ...this.attendant.rare(), ...this.pumper.rare(), ...this.ratking.rare(), ...this.anchor.rare(), ...this.ring.rare(), ...this.fair.rare(), ...this.polar.rare(), ...this.captain.rare()];
    if (!rare.length) return;
    // The first round of a rehearsal finds them by itself, and drawing them now would wait for each program in turn.
    if (this.instead) { for (const o of rare) o.visible = false; return; }
    const seen = rare.map((o) => { const all: THREE.Object3D[] = []; o.traverse((c) => { if (c.frustumCulled) { c.frustumCulled = false; all.push(c); } }); return all; }).flat();
    this.renderer.setRenderTarget(this.post.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    for (const o of seen) o.frustumCulled = true;
    for (const o of rare) o.visible = false;
  }

  resize(): void {
    const w = innerWidth, h = this.wide ? Math.min(innerHeight, Math.round(innerWidth / this.wide)) : innerHeight;
    const ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(MAX_PIXELS / (w * h)));
    this.renderer.setPixelRatio(ratio * this.quality);
    this.renderer.setSize(w, h, false);
    this.post.resize(this.renderer.domElement.width, this.renderer.domElement.height);
    this.tv.resize();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setQuality(quality: number): void {
    this.quality = quality;
    this.resize();
  }

  /** Direction from the player to the pointer, measured at gun height. */
  aimAt(pointer: { x: number; y: number }): { x: number; z: number } {
    this.raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), this.camera);
    // Crawlers and dogs are far below the gun, so pointing right at one would miss to the side of it.
    for (const [kind, y] of Object.entries(LOW)) {
      const { x: lx, z: lz } = this.under(y);
      if (this.world.zombies.some((z) => z.kind === kind && Math.hypot(z.x - lx, z.z - lz) < 0.6)) return { x: lx - this.world.player.x, z: lz - this.world.player.z };
    }
    // So are barrels.
    const { x: lx, z: lz } = this.under(0.5);
    if (this.world.objects.some((o) => explosive(o.prop) && Math.hypot(o.x - lx, o.z - lz) < 0.45)) return { x: lx - this.world.player.x, z: lz - this.world.player.z };
    // The heads of a boss are far above it.
    const { x: hx, z: hz } = this.under(2.2), head = this.world.boss?.alive.find((h) => Math.hypot(h.zombie.x - hx, h.zombie.z - hz) < 1.9);
    if (head) return { x: hx - this.world.player.x, z: hz - this.world.player.z };
    const { hauler, attendant, pumper, ratking } = this.world;
    // So are the lights and the camera he works with.
    const { anchor } = this.world, set = anchor?.alive && [anchor.zombie, ...anchor.gear.flatMap((g) => g.body ?? [])].find((b) => !b.under && Math.hypot(b.x - hx, b.z - hz) < 1.3);
    const ring = this.world.ringmaster, foe = ring?.alive && [ring.zombie, ...(ring.elephant?.alive ? [ring.elephant.zombie] : []), ...ring.gear.map((g) => g.body)].find((b) => !b.under && Math.hypot(b.x - hx, b.z - hz) < (b.kind === 'elephant' ? 2.4 : 1.3));
    if (foe) return { x: foe.x - this.world.player.x, z: foe.z - this.world.player.z };
    if (set) return { x: set.x - this.world.player.x, z: set.z - this.world.player.z };
    const rats = ratking?.alive && ratking.bodies.find((b) => !b.zombie.under && Math.hypot(b.x - hx, b.z - hz) < (b.form === 'whole' ? 1.6 : 1.1));
    if (rats) return { x: rats.x - this.world.player.x, z: rats.z - this.world.player.z };
    if (pumper?.alive && Math.hypot(pumper.x - hx, pumper.z - hz) < 1.4) return { x: pumper.x - this.world.player.x, z: pumper.z - this.world.player.z };
    if (attendant?.alive && Math.hypot(attendant.x - hx, attendant.z - hz) < 2) return { x: hx - this.world.player.x, z: hz - this.world.player.z };
    if (hauler?.alive && Math.hypot(hauler.x - hx, hauler.z - hz) < 1.5) return { x: hx - this.world.player.x, z: hz - this.world.player.z };
    const at = this.under(GUN_HEIGHT);
    return { x: at.x - this.world.player.x, z: at.z - this.world.player.z };
  }

  /** Where the pointer's ray is this far above the ground. */
  private under(above: number): Spot {
    const { origin, direction } = this.raycaster.ray, { player, level } = this.world, at = { x: player.x, z: player.z };
    // Ground that rises or falls is found by looking again from the height found last.
    for (let i = level.storeys ? 4 : 1; i > 0; i--) {
      // The camera is level until its first frame, and a level ray never meets the ground.
      const t = (this.base(at.x, at.z) + above - origin.y) / Math.min(direction.y, -0.01);
      at.x = origin.x + direction.x * t; at.z = origin.z + direction.z * t;
    }
    return at;
  }

  /** Where something in the street is on the screen, from -1 to 1 while it is in view. */
  onScreen(x: number, z: number): { x: number; y: number } {
    const at = new THREE.Vector3(x, 1 + this.base(x, z), z).applyMatrix4(this.camera.matrixWorldInverse), behind = at.z > -1;
    if (behind) at.z = -1; // The camera looks down, so only things toward it get there.
    at.applyMatrix4(this.camera.projectionMatrix);
    return { x: at.x, y: at.y };
  }

  /** The spot of ground under the pointer, from the player. */
  spotAt(pointer: { x: number; y: number }): { x: number; z: number } {
    this.raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), this.camera);
    const at = this.under(0), { player } = this.world;
    return { x: at.x - player.x, z: at.z - player.z };
  }

  /** The player went over to the other copy of a ramp. The view goes along, and nothing on screen changes, because from a ramp both floors are shown. */
  private changeFloors(from: Rect, dx: number): void {
    this.focus.x += dx;
    this.ramp = this.rampNow();
    this.effects.move(from, dx);
    for (const view of this.zombies.values()) if (within(from, view.lastX, view.lastZ)) view.lastX += dx;
    for (const c of this.corpses) {
      const { root } = c.model;
      if (!within(from, root.position.x, root.position.z)) continue;
      if (c.fall) c.fall.move(dx); else root.position.x += dx;
    }
  }

  handle(events: GameEvent[]): void {
    const { player } = this.world;
    for (const e of events) {
      this.boss.handle(e); this.hauler.handle(e); this.attendant.handle(e); this.pumper.handle(e); this.ratking.handle(e); this.anchor.handle(e); this.ring.handle(e); this.fair.handle(e); this.zoo.handle(e); this.docks.handle(e); this.polar.handle(e); this.captain.handle(e);
      switch (e.type) {
        case 'floor': this.changeFloors(e.from, e.dx); break;
        case 'shot': {
          const gun = this.weapons[e.weapon], muzzle = gun.hold + gun.muzzle, long = e.weapon !== 'pistol', side = (long ? -0.1 : -0.03) + (gun.carry?.x ?? 0), up = GUN_HEIGHT + (long ? 0.05 : 0.02) + (gun.carry?.y ?? 0) + gun.up;
          const mx = e.x + Math.sin(e.heading) * muzzle + Math.cos(e.heading) * side, mz = e.z + Math.cos(e.heading) * muzzle - Math.sin(e.heading) * side;
          if (e.weapon === 'flamethrower') {
            const reach = Math.max(...e.rays.map((r) => r.length)) - muzzle;
            for (const r of e.rays.slice(0, 2)) this.effects.jet(mx, up, mz, r.heading, Math.max(0.5, r.length - muzzle));
            if (this.rng() < 0.12) { const d = muzzle + reach * (0.35 + this.rng() * 0.6); this.effects.scorch(e.x + Math.sin(e.heading) * d, e.z + Math.cos(e.heading) * d); }
            this.kick = Math.max(this.kick, 0.2 + this.rng() * 0.15);
            break;
          }
          if (e.weapon === 'chainsaw') {
            const [r] = e.rays, reach = Math.min(r.length, 1.5), x = e.x + Math.sin(r.heading) * reach, z = e.z + Math.cos(r.heading) * reach;
            this.since = 0; this.kick = Math.max(this.kick, 0.16 + this.rng() * 0.14); this.shake = Math.max(this.shake, r.stoppedBy ? 0.09 : 0.03); this.biting = r.stoppedBy ? 0.18 : this.biting;
            // Blood off the chain goes up and back over whoever holds it. Anything harder throws sparks.
            if (r.stoppedBy) { const back = r.heading + Math.PI + (this.rng() - 0.5) * 1.8; this.effects.splash(x, up + 0.05, z, r.heading, 1.3, 5, 3.4); this.effects.splash(x, up + 0.1, z, back, 0.7, 4, 3.6); if (this.rng() < 0.35) this.effects.meatFrom(x, up, z, r.heading, 2.2, 2, 4.5); if (this.rng() < 0.16) this.effects.stain(x + (this.rng() - 0.5) * 1.4, z + (this.rng() - 0.5) * 1.4, 0.5 + this.rng() * 0.6); }
            else if (r.surface && r.length < 1.9) { this.effects.scrape(x, up, z, (this.rng() - 0.5) * 3, 3); if (this.rng() < 0.3) this.strike(x, z, r.heading, r.surface); }
            break;
          }
          for (const r of e.rays) {
            const ex = e.x + Math.sin(r.heading) * r.length, ez = e.z + Math.cos(r.heading) * r.length;
            if (r.length > muzzle) this.effects.tracer(mx, mz, ex, ez, up, (r.stoppedBy && LOW[r.stoppedBy]) ?? GUN_HEIGHT);
            if (r.surface) this.strike(ex, ez, r.heading, r.surface);
          }
          this.effects.muzzle(mx, up, mz, e.heading, e.weapon);
          this.kick = 1; this.since = 0; this.spent = Math.min(3, this.spent + 1);
          { const drill = this.drills[e.weapon]; if (this.inHand !== e.weapon) { this.inHand = e.weapon; drill?.draw(); } drill?.shot(); }
          this.shake = Math.max(this.shake, WEAPONS[e.weapon].kick * 0.32);
          break;
        }
        case 'zombieHit': {
          const view = this.zombies.get(e.id);
          // Those are drawn in ratstage.ts.
          if (e.kind === 'polar' || e.kind === 'captain' || e.kind === 'ratking' || e.kind === 'ratmass' || e.kind === 'rattail' || e.kind === 'anchor' || e.kind === 'newsgear' || e.kind === 'ringmaster' || e.kind === 'elephant' || e.kind === 'ringgear') break;
          // Flames lick at a body many times a second, without a jolt or a splash of blood.
          if (!e.bullet && e.damage < 12) break;
          if (e.kind === 'roaches') {
            this.roaches?.hit(e.id, e.heading);
            this.effects.splash(e.x, 0.05, e.z, e.heading, 1.2, 9, 1.8, 0x8a7a4a);
            break;
          }
          // The hit sends a ripple through whatever is soft.
          if (view) { view.flash = 1; view.swing.z = Math.max(-1.2, view.swing.z - 0.7); }
          const y = LOW[e.kind] ?? (e.kind === 'colossus' ? 1.2 + this.rng() * 1.1 : e.kind === 'hauler' || e.kind === 'attendant' ? 1.6 + this.rng() * 1.8 : 1.05 + this.rng() * 0.45), force = clamp(e.damage / 30, 0.35, 1.1);
          view?.body?.struck(e.heading, force);
          view?.hound?.struck(e.heading, force);
          if (e.bullet) view?.hound?.pierce(e.heading, this.rng);
          // Tar closes over a hole.
          if (view && e.bullet && e.kind !== 'tarman') this.pierce(view.model, e.heading, y);
          // On the side of him that the bullet came from.
          const deep = e.kind === 'hauler' ? 0.8 : e.kind === 'attendant' ? 1.2 : 0;
          this.effects.wound(e.x - Math.sin(e.heading) * deep, y, e.z - Math.cos(e.heading) * deep, e.heading, e.bullet ? 0.6 : 0.2, e.kind === 'tarman' ? TAR : undefined);
          break;
        }
        case 'gutLash':
          this.effects.dust(e.x, e.z, 1.1);
          this.effects.splash(e.x, 0.1, e.z, 0, 3.14, 14, 3, 0x2a1a12);
          this.shake = Math.max(this.shake, 0.22);
          break;
        case 'zombieKneels':
          if (e.xp) this.effects.label(`+${e.xp} XP`, e.x, 2.1, e.z, '#ffd84a');
          this.effects.splash(e.x, 1.1, e.z, e.heading, 2.2, 22, 2.6, TAR);
          this.effects.dust(e.x, e.z, 0.8);
          this.shake = Math.max(this.shake, 0.12);
          break;
        case 'zombieRises': this.effects.splash(e.x, 0.3, e.z, e.heading, 3.14, 14, 1.8, TAR); break;
        case 'zombieDied': {
          if (e.kind === 'roaches') {
            this.effects.label(`+${e.xp} XP`, e.x, 0.7, e.z, '#ffd84a');
            this.effects.splash(e.x, 0.05, e.z, e.heading, 2.4, 18, 1.4, 0x8a7a4a);
            this.effects.stain(e.x, e.z, 0.5);
            this.roaches?.died(e.id);
            break;
          }
          const crawler = e.kind === 'crawler', view = this.zombies.get(e.id);
          if (e.shatters) {
            this.effects.frost(e.x, e.z, e.shatters);
            this.effects.meatFrom(e.x, LOW[e.kind] ?? 1.1, e.z, e.heading, Math.PI, 12, 5);
            this.shake = Math.max(this.shake, 0.2);
          }
          if (!crawler) this.effects.label(`+${e.xp} XP`, e.x, view?.hound?.tall ?? 2.1, e.z, '#ffd84a');
          // Nothing is left to fall over. The burst that follows does the rest.
          if ((ZOMBIES[e.kind] as ZombieDef).bursts) break;
          if (e.shatters && !view?.hound?.stays) { if (view) { (view.city as Carny | undefined)?.gone?.(); this.discard(view.model); this.zombies.delete(e.id); } break; }
          if (view) {
            this.zombies.delete(e.id);
            view.model.material.emissive.setScalar(0);
            view.city?.die(e);
            const v = view.hound?.carried ?? 0, way = view.model.root.rotation.y;
            this.corpses.push({ model: view.model, hound: view.hound, fall: view.model.person && this.collapse(view.model.person, e.heading, e.push, 1.25), crawler, age: 0, vx: Math.sin(e.heading) * e.push * 0.7 + Math.sin(way) * v, vz: Math.cos(e.heading) * e.push * 0.7 + Math.cos(way) * v, spin: (this.rng() - 0.5) * 2 });
          }
          if (view?.model.person && e.push > 5 && this.rng() < 0.4) {
            // Hit this hard, the head goes.
            view.model.person.bones.head.scale.setScalar(0.001);
            this.effects.meatFrom(e.x, 1.6, e.z, e.heading, 1, 10, 4);
            this.effects.wound(e.x, 1.6, e.z, e.heading, 1.4);
          }
          const size = ZOMBIES[e.kind].radius, y = LOW[e.kind] ?? 1.2, fallen = LOW[e.kind] ? 0.1 : 0.9 + e.push * 0.15;
          this.effects.wound(e.x, y, e.z, e.heading, clamp(e.push / 4, 0.7, 2));
          this.effects.meatFrom(e.x, y, e.z, e.heading, 0.7, Math.round(clamp(e.push * 2, 3, 14)), 3 + e.push * 0.4);
          if (!view?.model.person) this.effects.pool(e.x + Math.sin(e.heading) * fallen, e.z + Math.cos(e.heading) * fallen, size * (1.4 + this.rng() * 0.6));
          break;
        }
        case 'surfaced': this.effects.water(e.x, -CREEK.water, e.z, 1); this.shake = Math.max(this.shake, 0.08); break;
        case 'burst': {
          const view = this.zombies.get(e.id);
          if (view) { (view.city as Carny | undefined)?.gone?.(); this.discard(view.model); this.zombies.delete(e.id); }
          if (e.kind === 'matron') {
            this.effects.gush(e.x, e.z, e.radius);
            this.shake = Math.max(this.shake, 0.5);
            break;
          }
          this.effects.gore(e.x, e.z, e.radius, 0x3e4d10, 0x300604, [0x3a4514, 0x4a100c, 0x2e0705, 0x566022]);
          for (let i = 0; i < 2; i++) this.effects.stain(e.x + (this.rng() - 0.5) * 3.4, e.z + (this.rng() - 0.5) * 3.4, 0.7 + this.rng() * 0.6);
          this.shake = Math.max(this.shake, 0.45);
          break;
        }
        case 'pickup':
          this.effects.label(e.label, player.x, 2.4, player.z, '#ffffff');
          this.effects.motes(player.x, 1, player.z, 14, 0xffd890);
          break;
        case 'levelUp':
          this.effects.motes(player.x, 1, player.z, 46, 0xffc040);
          break;
        case 'explosion':
          this.effects.blast(e.x, e.z, e.radius);
          this.shake = Math.max(this.shake, 0.55);
          break;
        case 'thrown': this.swing = SWING; break;
        case 'dodge': this.roll = { age: 0, heading: e.heading, landed: false }; this.effects.dust(player.x, player.z, 0.7); break;
        case 'blast':
          if (e.kind === 'frag') {
            this.effects.blast(e.x, e.z, e.radius * 0.62);
            this.effects.ring(e.x, e.z, e.radius, 0xffb070);
          } else if (e.kind === 'molotov') this.effects.splashFire(e.x, e.z, e.radius);
          else this.effects.frost(e.x, e.z, e.radius);
          this.shake = Math.max(this.shake, e.kind === 'frag' ? 0.7 : 0.28);
          break;
        case 'nestDestroyed': {
          const n = this.nests.get(e.id);
          if (n) n.gone = 1e-3;
          this.effects.dust(e.x, e.z, 1.4); this.effects.gore(e.x, e.z, 1.7, 0x5a3c18, 0x2a1a0c, [0x3a2410, 0x20140a, 0x6a4a20]);
          this.shake = Math.max(this.shake, 0.3);
          break;
        }
        case 'detonated': {
          const model = this.barrels.get(e.id), near = clamp(1 - Math.hypot(e.x - player.x, e.z - player.z) / 26, 0, 1);
          if (model) { this.dynamic.remove(model); this.barrels.delete(e.id); }
          this.effects.blast(e.x, e.z, e.radius * 0.66);
          this.effects.ring(e.x, e.z, e.radius, 0xffb070);
          if (e.prop === 'fueldrum' || e.prop === 'gascan') this.effects.splashFire(e.x, e.z, e.radius);
          if (e.prop === 'powerunit') {
            this.wrecks.leave(e.x, e.z, model?.rotation.y ?? 0);
            this.effects.arc(e.x, 1.4, e.z, 3, 40);
            this.effects.ring(e.x, e.z, e.radius, 0x4f8cff);
            this.discharges.push({ x: e.x, z: e.z, radius: e.radius, age: 0 });
          }
          this.wrecks.launch(e.prop, e.x, e.z, this.world.colliders);
          this.shake = Math.max(this.shake, near * (e.prop === 'propane' ? 1 : 0.8));
          break;
        }
        case 'shorted':
          this.effects.arc(e.x, 1.3, e.z, 1.8, 26);
          this.shake = Math.max(this.shake, 0.2);
          break;
        case 'zapped': {
          const unit = this.barrels.get(e.id), from = unit ? this.terminal(unit, Math.floor(this.rng() * 4)) : new THREE.Vector3(e.x, this.base(e.x, e.z) + (e.id ? 2 : 1.15), e.z);
          this.leaps.push({ from, victim: e.victim, x: e.tx, z: e.tz, age: 0 });
          this.effects.arc(e.tx, 1.1, e.tz, 0.7, 5);
          break;
        }
        case 'bikeCrash': this.effects.dust(e.x, e.z, 1.2); this.effects.scrape(e.x, 0.3, e.z, 0, 14); this.shake = Math.max(this.shake, 0.14); break;
        case 'bikeTips': this.effects.arc(e.x, 0.8, e.z, 1.1, 14); break;
        case 'bikeSkid': this.effects.scrape(e.x, 0.1, e.z, 0, 10); break;
        case 'playerFelled': this.effects.dust(player.x, player.z, 1.4); this.shake = Math.max(this.shake, 0.55); break;
        case 'shieldHit': this.effects.impact(e.x, e.y, e.z, -Math.sin(e.heading), -Math.cos(e.heading), 'metal', false); break;
        case 'cartHit': this.effects.impact(e.x, 0.8, e.z, 0, 0, 'metal', false); break;
        case 'hugs': this.shake = Math.max(this.shake, 0.25); break;
        case 'jumperLands':
          this.effects.dust(e.x, e.z, 1.7); this.effects.pool(e.x, e.z, 0.9); this.effects.splash(e.x, 0.15, e.z, 0, Math.PI, 22, 3.2); this.effects.meatFrom(e.x, 0.3, e.z, 0, Math.PI, 5, 3);
          this.shake = Math.max(this.shake, 0.32); break;
        case 'cartBlows': { // Most often the blast kills him too, and then nobody poses him again.
          const c = this.zombies.get(e.id)?.city; if (c instanceof Citizen) c.blow(e.heading);
          this.effects.blast(e.x, e.z, e.radius * 0.66); this.effects.ring(e.x, e.z, e.radius, 0xffb070); this.effects.splashFire(e.x, e.z, e.radius * 0.6);
          this.shake = Math.max(this.shake, clamp(1 - Math.hypot(e.x - player.x, e.z - player.z) / 26, 0, 1)); break; }
        case 'bowled': this.effects.dust(e.x, e.z, 1.2); this.shake = Math.max(this.shake, 0.16); break;
        case 'bulletTime': this.effects.ring(player.x, player.z, 6, 0x9cc4ff); break;
        case 'shove': this.effects.ring(e.x, e.z, e.radius, 0x8cc4ff); break;
        case 'burn':
          this.effects.tongue(e.x, 0.5, e.z, 0.9);
          break;
        case 'lastStand':
          this.effects.ring(player.x, player.z, 4, 0xffd84a);
          break;
        case 'playerHurt':
          this.shake = Math.max(this.shake, e.slow ? 0.15 : 0.4);
          this.pain = Math.max(this.pain, e.slow ? 0.4 : 0.9);
          if (e.slow === 'acid') this.effects.splash(player.x, 0.2, player.z, 0, Math.PI, 6, 1.6, 0x4a5a18);
          else if (!e.slow) this.effects.wound(player.x, 1.25, player.z, this.rng() * 6.28, 0.3);
          break;
        case 'afflicted':
          this.effects.label(AILMENTS[e.element].name, e.x, e.who === 'player' ? 2.5 : e.who === 'zombie' && this.world.zombies.some((z) => z.id === e.id && (ZOMBIES[z.kind] as ZombieDef).boss) ? 4.4 : 2.2, e.z, ELEMENTS[e.element].color);
          if (e.element === 'ice') this.effects.motes(e.x, 1, e.z, 16, 0xbfe6ff);
          if (e.element === 'electric') { this.effects.arc(e.x, 1, e.z, 1.3, 14); if (e.who === 'player') this.shake = Math.max(this.shake, 0.4); }
          break;
        case 'ruined': {
          const o = this.world.objects.find((b) => b.id === e.id);
          if (o) this.char(o);
          this.effects.scorch(e.x, e.z);
          break;
        }
        case 'playerDied':
          this.effects.pool(player.x, player.z, 1.1);
          break;
      }
    }
  }

  /** Marks where a bullet went in and, larger, where it came out. */
  private pierce({ person }: ZombieModel, heading: number, y: number): void {
    if (!person) return;
    const from = heading - person.root.rotation.y, k = person.at.head.y / 1.55, off = (this.rng() - 0.5) * 0.2;
    person.wound(-Math.sin(from) * 0.13 + Math.cos(from) * off, y * k, -Math.cos(from) * 0.12 - Math.sin(from) * off, 0.045);
    if (this.rng() < 0.7) person.wound(Math.sin(from) * 0.13 + Math.cos(from) * off, y * k, Math.cos(from) * 0.12 - Math.sin(from) * off, 0.075);
  }

  private collapse(person: Person, heading: number, push: number, height: number): Ragdoll {
    const v = clamp(push * 0.8, 1.1, 8);
    return new Ragdoll(person, new THREE.Vector3(Math.sin(heading) * v, 0.25 + push * 0.16, Math.cos(heading) * v), height + this.base(person.root.position.x, person.root.position.z), new THREE.Vector3(), (x, z) => this.floor(x, z), this.rng);
  }

  /** A bullet meets the street. It must have come through whichever face looks back along its path. */
  private strike(x: number, z: number, heading: number, surface: Surface): void {
    const back = { x: -Math.sin(heading), z: -Math.cos(heading) };
    let n = back, scar = false;
    for (const { def: b } of this.buildings) {
      if (x < b.x0 - 0.15 || x > b.x1 + 0.15 || z < b.z0 - 0.15 || z > b.z1 + 0.15) continue;
      const sides = [{ d: Math.abs(x - b.x0), x: -1, z: 0 }, { d: Math.abs(x - b.x1), x: 1, z: 0 }, { d: Math.abs(z - b.z0), x: 0, z: -1 }, { d: Math.abs(z - b.z1), x: 0, z: 1 }];
      n = sides.sort((p, q) => p.d - q.d)[0]; scar = true;
    }
    this.effects.impact(x, GUN_HEIGHT, z, n.x, n.z, surface, scar);
  }

  /** `showLaser` draws the aiming line, which replaces the mouse crosshair on a controller. */
  render(dt: number, showLaser: boolean): void {
    this.post.out = this.bars.out = this.tv.target;
    this.draw(dt, showLaser);
    this.tv.show();
  }

  /** Plays the picture from a tape, on a tube, or neither. */
  watchOn(vhs: boolean, crt: boolean, worn = this.tv.worn): void { this.tv.vhs = vhs; this.tv.worn = worn; this.tv.crt = crt; this.tv.resize(); }

  private draw(dt: number, showLaser: boolean): void {
    if (this.film) { this.film.draw(dt); return; }
    this.time += dt;
    this.within = 0;
    this.ramp = this.rampNow();
    this.updatePlayer(dt, showLaser);
    this.updateZombies(dt);
    this.updateCorpses(dt);
    this.updateObjects(dt);
    this.boss.update(dt, this.time);
    this.hauler.update(dt, this.time);
    this.attendant.update(dt, this.time);
    this.pumper.update(dt, this.time);
    this.ratking.update(dt, this.time);
    this.anchor.update(dt, this.time);
    this.ring.update(dt, this.time);
    this.fair.update(dt, this.time);
    this.zoo.update(dt, this.time);
    this.docks.update(dt, this.time);
    this.polar.update(dt, this.time);
    this.captain.update(dt, this.time);
    this.shake = Math.max(this.shake, this.fair.shake, this.zoo.shake, this.docks.shake);
    this.drawBolts(dt);
    this.updatePickups();
    this.effects.update(dt, this.camera);
    this.acid.update(this.world.puddles, this.time, dt, (x, z) => this.effects.bubble(x, z));
    this.throwing.update(this.world, this.time, dt, this.effects, (x, z) => this.near({ x, z }, 22, 18));
    this.lightFires();
    this.lightStreet(dt);
    for (const p of this.fires) {
      if (!this.near(p, 20, 16)) continue;
      if (p.smoke && this.rng() < dt * 3) this.effects.plume(p.x, p.y, p.z, p.smoke);
      if (p.drawn) { if (this.rng() < dt * 3.5) this.effects.ember(p.x + (this.rng() - 0.5) * 3, p.y, p.z + (this.rng() - 0.5) * 2); continue; }
      if (!p.size) { if (this.rng() < dt * 15) this.effects.flame(p.x, p.y, p.z); continue; }
      // A heap burns in tongues of every size, tallest in the middle.
      if (this.rng() < dt * 34) {
        const far = this.rng() ** 0.7, way = this.rng() * 6.28;
        this.effects.flame(p.x + Math.cos(way) * far * 0.85, p.y - far * 0.3 + (1 - far) * 0.25, p.z + Math.sin(way) * far * 0.6, p.size * (1.35 - far * 0.75));
      }
    }
    this.updateCamera(dt);
    if (this.world.level.crew === 'city') this.runCity();
    this.fadeBuildings(dt);
    groundTime.value = this.time % 1000;
    if (this.wreck) this.wreck.hull.time.value = this.time % 1000;
    if (this.world.level.woods || this.world.level.wild) stirWoods(this.time, this.world.player.x, this.world.player.z);
    this.rain.update(this.time, this.focus.x, this.focus.y, this.focus.z);
    this.post.ground = this.focus.y;
    this.lightAir(dt);
    if (this.instead) { this.instead(); return; }
    const join = this.ramp && this.joins(this.ramp);
    if (join) this.renderBeyond(this.ramp!, join);
    const picture = () => this.post.render(this.scene, this.camera, this.time, join);
    if (this.unsent && !this.portrait) this.sendAll(picture); else picture();
    this.anchor.film(this.renderer, this.camera);
    this.drawBars();
  }

  private drawBars(): void {
    if (this.portrait || !this.bars.on) return;
    this.bars.begin();
    for (const z of this.world.zombies) {
      if (z.kind === 'colossus') { const c = this.boss.crown(z); this.bars.add(c.x, c.y, c.z, 160, z.health / z.fullHealth, z.ailing, true); continue; }
      if (z.kind === 'hauler') { if (!z.under) { const c = this.hauler.brow(); this.bars.add(c.x, c.y, c.z, 190, z.health / z.fullHealth, z.ailing, true); } continue; }
      if (z.kind === 'attendant') { if (this.world.attendant!.phase === 'fight') { const c = this.attendant.brow(); this.bars.add(c.x, c.y, c.z, 190, z.health / z.fullHealth, z.ailing, true); } continue; }
      if (z.kind === 'pumper') { if (this.world.pumper!.phase === 'fight') { const c = this.pumper.brow(); this.bars.add(c.x, c.y, c.z, 150, z.health / z.fullHealth, z.ailing, true); } continue; }
      if (z.kind === 'captain') { if (this.world.captain?.phase === 'fight' && !z.under && !this.captain.hidden) { const c = this.captain.brow(); this.bars.add(c.x, c.y, c.z, 190, z.health / z.fullHealth, z.ailing, true); } continue; }
      if (z.kind === 'polar') { if (this.world.bear?.phase === 'fight' && !z.under) { const c = this.polar.brow(); this.bars.add(c.x, c.y, c.z, 190, z.health / z.fullHealth, z.ailing, true); } continue; }
      if (z.kind === 'ringmaster' || z.kind === 'elephant' || z.kind === 'ringgear') { const gear = z.kind === 'ringgear', c = this.world.ringmaster?.phase === 'fight' && (!z.under || (z.kind === 'ringmaster' && this.world.ringmaster.riding)) && (!gear || z.health < z.fullHealth) && !(z.kind === 'ringmaster' && this.world.ringmaster.riding) && this.ring.brow(z.id); if (c) this.bars.add(c.x, c.y, c.z, gear ? 80 : z.kind === 'elephant' ? 200 : 170, z.health / z.fullHealth, z.ailing, !gear); continue; }
      if (z.kind === 'anchor' || z.kind === 'newsgear') { const c = this.world.anchor?.phase === 'fight' && !z.under && (z.kind === 'anchor' || z.health < z.fullHealth) && this.anchor.brow(z.id); if (c) this.bars.add(c.x, c.y, c.z, z.kind === 'anchor' ? 170 : 70, z.health / z.fullHealth, z.ailing, z.kind === 'anchor'); continue; }
      if (z.kind === 'ratking' || z.kind === 'ratmass' || z.kind === 'rattail') { if (this.world.ratking?.phase === 'fight' && !z.under) { const c = this.ratking.brow(z.id); this.bars.add(c.x, c.y, c.z, z.kind === 'ratking' ? 190 : z.kind === 'ratmass' ? 120 : 90, z.health / z.fullHealth, z.ailing, true); } continue; }
      if ((z.climb ?? 1) < 0.6) continue;
      // Under water and in the air there is nothing to hit yet, and a bar would give a lurker away.
      if (z.under || z.state === 'thrown' || !this.near(z, 24, 20)) continue;
      const tall = TALL[z.kind] ?? 2.05, flat = z.state === 'down' ? floored(z) : z.state === 'kneel' ? 0.35 : 0;
      this.bars.add(z.x, this.floor(z.x, z.z) + lerp(tall, Math.min(tall, 0.7), flat), z.z, 26 + ZOMBIES[z.kind].radius * 42, z.health / z.fullHealth, z.ailing);
    }
    this.bars.draw();
  }

  /** The ramp the player is on. */
  private ramp?: Ramp;
  /** On a ramp two floors are drawn, which says nothing about how fast the rest of the level is. */
  get climbing(): boolean { return !!this.ramp; }
  private rampNow(): Ramp | undefined { const { level, player: p } = this.world; return this.portrait ? undefined : level.storeys?.ramps.find((r) => within(r, p.x, p.z)); }

  /** Whether something is close enough to the middle of the picture to be seen, on either floor when the player is on a ramp. */
  private near(o: Spot, w: number, d: number): boolean {
    const x = o.x - this.focus.x;
    return Math.abs(o.z - this.focus.z) < d && (Math.abs(x) < w || (!!this.ramp && Math.abs(x - this.ramp.copy) < w));
  }

  /** A level is strewn with things that stay where they are. Those far from the view are taken out of the scene, which is gone through several times for every picture. */
  private attend(o: THREE.Object3D): boolean {
    const here = this.near(o.position, 48, 48);
    if (here !== !!o.parent) { if (here) this.dynamic.add(o); else this.dynamic.remove(o); }
    return here;
  }

  /** How the ramp's two floors share the picture, or nothing while only the one the player is on is in it. */
  private joins(r: Ramp): Join | undefined {
    // Narrow windows see further.
    const wide = this.pullBack() - 1, moves = CUT_MOVES + CUT * wide, climbed = clamp((r.z1 - this.world.player.z) / (r.z1 - r.z0), 0, 1), z = (r.z0 + r.z1) / 2;
    const cut = r.z1 - CUT - lerp(moves, -moves, climbed), up = r.copy > 0, slope = (z: number) => lerp(r.y1, r.y0, clamp((r.z1 - z) / (r.z1 - r.z0), 0, 1));
    this.camera.updateMatrixWorld();
    // The ramp lies lower in the picture than the upper floor, and what stands on that floor reaches higher.
    const row = new THREE.Vector3(this.focus.x, up ? slope(cut + 2.3) : r.y0 + 5, up ? cut + 2.3 : cut - 1.9).project(this.camera).y / 2 + 0.5;
    const from = up ? clamp(row - 0.03, 0, 1) : 0, to = up ? 1 : clamp(row + 0.03, 0, 1);
    if (to - from < 0.001) return undefined;
    return { beyond: Math.sign(r.copy), x: (r.x0 + r.x1) / 2, z, from, to, w: (r.x1 - r.x0) / 2 - 0.32, d: (r.z1 - r.z0) / 2 - 0.4, cut: cut - z };
  }

  /** Draws the ramp's other floor from the same place on it, with the same torch. */
  private renderBeyond(r: Ramp, join: Join): void {
    const shade = this.shade;
    this.stepAside(r.copy);
    this.shade = this.indoors(r.copy);
    this.shine();
    this.post.render(this.scene, this.camera, this.time, { ...join, x: join.x + r.copy }, true);
    this.stepAside(-r.copy);
    this.shade = shade;
    this.shine();
  }
  private stepAside(dx: number): void {
    this.focus.x += dx;
    for (const o of [this.camera, this.player.root, this.torch, this.torch.target, this.bounce, this.laser, this.moon, this.moon.target]) o.position.x += dx;
    this.effects.shine(dx);
  }
  /** Lights what is in view after a step to another floor. */
  private shine(): void {
    this.lightFires();
    this.lightStreet(0);
    this.moon.intensity = this.moonlight * (1 - 0.6 * this.shade);
    this.rain.update(this.time, this.focus.x, this.focus.y, this.focus.z);
    this.lightAir(0);
  }

  /** Tells the mist, smoke and rain what is shining. */
  private lightAir(dt: number): void {
    const { lights } = this.post, { player } = this.world;
    const show = (i: number, l: THREE.PointLight | THREE.SpotLight, share: number, cone: boolean) => {
      const s = lights[i];
      s.x = l.position.x; s.y = l.position.y; s.z = l.position.z; s.cone = cone;
      s.color.copy(l.color); s.power = l.intensity * share;
    };
    this.lampLights.forEach((l, i) => show(i, l, (i === LAMP_LIGHTS - 1 && this.sought > 0.5) || (i === 2 && this.onEngine) ? 0 : 0.0024, true));
    this.fireLights.forEach((l, i) => show(LAMP_LIGHTS + i, l, 0.0016, false));
    show(LAMP_LIGHTS + FIRE_LIGHTS, this.beacon, 0.0011, false);
    this.effects.lights(lights.slice(LAMP_LIGHTS + FIRE_LIGHTS + 1));
    // The picture drains of colour at the edges when hurt, and stays that way near death.
    this.pain = Math.max(0, this.pain - dt * 1.4);
    const low = clamp(1 - player.health / (this.world.progression.stats.maxHealth * 0.35), 0, 1);
    // Comes in at once and fades out as the zombies pick up speed.
    this.post.slow += (Math.min(1, this.world.bulletTime / 0.35) - this.post.slow) * (1 - Math.exp(-14 * dt));
    this.post.hurt = Math.max(this.pain, low * (0.55 + 0.15 * Math.sin(this.time * 5)));
  }

  /** How far one of the lamps has turned to the boss of the parking lot, 0 to 1. */
  private sought = 0;
  /** Whether the engine of the zoo has one of the street's lights, which then leaves no haze in the air. */
  private onEngine = false;

  /** Moves the few real lights to whatever is nearest, and dims each before it has to jump. */
  private lightStreet(dt: number): void {
    const { x, z } = this.focus, away = (f: Spot) => Math.hypot(f.x - x, f.z - z);
    if (this.world.level.woods) this.lightWoods(away);
    const lamps = this.lamps.filter((l) => !l.out?.()).sort((a, b) => away(a) - away(b));
    // On the network's plaza one of them is the camera's, and in the dark the others flash with the live wires.
    const shown = this.anchor.lights(), dark = Math.max(this.anchor.dark, this.ring.dark), tent = this.world.level.rink ? this.polar.lights() : this.world.level.pier ? this.captain.lights() : this.ring.lights();
    // In the parking lot the farthest of them goes out, and comes back as a break in the clouds over the boss, who would be lost in the dark.
    const h = this.world.hauler ?? this.world.attendant ?? this.world.pumper ?? this.world.ratking, seen = !!h && (h !== this.world.hauler || h.phase !== 'enter' || h.time > HAULER_ENTRANCE.shadow), up = h ? this.base(h.x, h.z) : 0;
    this.sought = clamp(this.sought + (seen ? dt : -dt) / 0.8, 0, 1);
    this.lampLights.forEach((light, i) => {
      const dim = i === LAMP_LIGHTS - 1 ? this.sought : 0;
      if (h && dim > 0.5) {
        light.position.set(h.x + 0.6, up + 9.2, h.z + 5);
        light.target.position.set(h.x, up + 1.8, h.z);
        light.distance = 20; light.angle = 0.46;
        light.color.setHex(0xb9cbea);
        light.intensity = 150 * (dim * 2 - 1);
        return;
      }
      const s = tent.length ? tent[i] : i === LAMP_LIGHTS - 1 ? shown[0] : dark > 0.95 ? shown[i + 1] : undefined;
      if (tent.length && !s) { light.intensity = 0; return; }
      if (s) {
        light.position.set(s.x, s.y, s.z);
        light.target.position.set(s.to.x, 0, s.to.z);
        light.distance = 'far' in s ? s.far : 18; light.angle = s.angle;
        light.color.setHex(s.color);
        light.intensity = s.power;
        return;
      }
      const l = lamps[i];
      if (!l) return;
      const t = this.time * 9 + l.x, stutter = l.failing && Math.sin(t) + Math.sin(t * 2.7) + Math.sin(t * 0.31) > 1.1 ? 0.12 : 1;
      light.position.set(l.x, l.y, l.z);
      light.distance = l.far ?? 12; light.angle = l.wide ?? 1.05;
      const on = l.to ?? l;
      light.target.position.set(on.x, this.base(on.x, on.z), on.z);
      light.color.setHex(l.color ?? (l.cold ? 0xcfe0c4 : 0xffb066));
      light.intensity = (l.power ?? (l.cold ? 44 : 62)) * stutter * clamp((32 - away(l)) / 8, 0, 1) * (1 - dim * 2 > 0 ? 1 - dim * 2 : 0) * (1 - dark);
    });
    // The engine of the zoo takes over the third while it is about.
    const { train } = this.zoo;
    this.onEngine = false;
    if (train?.root.visible) {
      const light = this.lampLights[2], off = away(train.cars[0].position), taken = this.onEngine = off < 48;
      if (taken) train.headlight(light, clamp((48 - off) / 8, 0, 1)); else light.intensity *= clamp((off - 48) / 8, 0, 1);
      light.penumbra = taken ? 0.7 : 0.9; light.decay = taken ? 1.7 : 1.2;
    }
    const car = [...this.patrolCars].sort((a, b) => away(a) - away(b))[0];
    if (car) {
      const beat = (this.time * 1.7) % 1;
      this.beacon.color.setHex(beat < 0.5 ? 0xff1a10 : 0x1e4cff);
      this.beacon.position.set(car.x, 2.3 + this.base(car.x, car.z), car.z);
      this.beacon.intensity = Math.abs(Math.sin(beat * Math.PI * 4)) * 42 * clamp((32 - away(car)) / 8, 0, 1);
    } else this.beacon.intensity = 0;
  }

  /** With no street lamps about, their lights glow over the fires next in line after those that lightFires() takes. */
  private lightWoods(away: (f: Spot) => number): void {
    const more = [...this.fires].sort((a, b) => away(a) - away(b)).slice(FIRE_LIGHTS);
    this.lampLights.forEach((light, i) => {
      const f = more[i];
      if (!f) { light.intensity = 0; return; }
      light.position.set(f.x, f.y + 4.2, f.z);
      light.target.position.set(f.x, 0, f.z);
      light.color.setHex(0xff7a2c);
      light.intensity = (54 + Math.sin(this.time * 12 + f.x) * 9 + Math.sin(this.time * 29 + f.z) * 9) * clamp((30 - away(f)) / 8, 0, 1);
    });
  }

  private get moonlight(): number { const { woods, sewer } = this.world.level; return woods ? WOODS_MOON : sewer ? SEWER_MOON : MOON * (1 - 0.8 * this.anchor.dark) * (1 - 0.85 * this.ring.dark) * (1 - 0.9 * this.fair.dark) * (1 - 0.92 * this.zoo.dark); }

  private lightFires(): void {
    const { x, z } = this.focus, away = (f: Spot) => Math.hypot(f.x - x, f.z - z);
    const blue = (o: object) => o === this.world.player || ('prop' in o && live(o as StreetObject));
    const { player } = this.world, nearest: Spot[] = [...this.fires, ...(player.ailing.active.electric ? [player] : []), ...this.world.objects.filter((o) => o.ailing.active.fire || live(o)), ...this.world.patches.filter((o) => burns(o) && patchRadius(o) > 1)].sort((a, b) => away(a) - away(b));
    this.fireLights.forEach((light, i) => {
      const f = nearest[i];
      if (!f) { light.intensity = 0; return; }
      // Dim with distance, so a light has faded out before it moves to another fire.
      const strength = clamp((30 - away(f)) / 8, 0, 1);
      light.position.set(f.x, this.base(f.x, f.z) + ('y' in f ? (f as SceneView['fires'][number]).y + 0.65 + ((f as SceneView['fires'][number]).size ?? 0) * 0.4 : blue(f) ? 2.4 : 1.7), f.z);
      light.color.setHex(blue(f) ? 0x4a86ff : 0xff8a3a);
      // Electricity flashes, fire flickers.
      if (blue(f)) { light.intensity = strength * (14 + 60 * this.rng() ** 2); return; }
      light.intensity = strength * (26 + Math.sin(this.time * 13 + f.x) * 5 + Math.sin(this.time * 31 + f.z) * 5);
    });
  }

  private tilt = 0;
  /** A gun is drawn when a level begins and whenever the player goes back to it. */
  private readonly drills = drillsOf();
  private inHand: WeaponId | null = null;
  private readonly ready = new THREE.Vector3(); private readonly wrist = new THREE.Matrix4();

  private updatePlayer(dt: number, showLaser: boolean): void {
    const p = this.world.player, m = this.player;
    m.root.position.set(p.x, this.heroStands(), p.z);
    if (!p.ailing.active.ice) this.rollOn(dt);
    m.root.rotation.y = this.bodyHeading();
    const speed = Math.hypot(p.vx, p.vz), top = this.world.progression.stats.moveSpeed, { barrels } = this.weapons[this.world.weapon.id];
    // Six barrels take turns, so a full turn is six shots.
    this.since += dt;
    if (this.world.weapon.id === 'chainsaw') this.runSaw(dt);
    if (barrels) barrels.rotation.z -= p.spin * dt * (WEAPONS.minigun.fireRate / 6) * Math.PI * 2;
    if (this.hero) { this.actPlayer(dt, this.hero); this.eject(); this.lightPlayer(showLaser); return; }
    if (p.plunge) this.plunge(p.plunge);
    // The body faces the aim while the legs step the way the player walks, forward or backward.
    let walk = speed > 0.3 ? angleDelta(p.heading, Math.atan2(p.vx, p.vz)) : 0, way = 1;
    if (Math.abs(walk) > Math.PI / 2 + 0.1) { walk = angleDelta(Math.PI, walk); way = -1; }
    this.legTurn += (walk - this.legTurn) * (1 - Math.exp(-14 * dt));
    m.legL.rotation.order = m.legR.rotation.order = 'YXZ';
    m.legL.rotation.y = m.legR.rotation.y = this.legTurn;
    this.stride += speed * dt * 2.3 * way;
    const swing = Math.sin(this.stride) * (hasModels ? 0.55 : 0.75) * Math.min(1, speed / top);
    m.legL.rotation.x = swing; m.legR.rotation.x = -swing;
    m.torso.position.y = m.hip + Math.abs(Math.cos(this.stride)) * 0.05 * Math.min(1, speed / top);
    this.kick = Math.max(0, this.kick - dt * 9);
    const reloading = p.reloading > 0 ? Math.sin(this.world.reloadProgress * Math.PI) : 0;
    const gun = this.world.weapon.id, shouldered = hasModels && (gun === 'rifle' || gun === 'shotgun');
    m.hand.position.set(shouldered ? -0.07 : 0, hasModels ? GUN_HEIGHT + 0.03 - m.hip : 0.42, this.weapons[gun].hold - this.kick * 0.09);
    // Loading shell by shell, the gun stays tilted while the left hand goes back and forth.
    const { shells }: WeaponDef = WEAPONS[gun], tilt = shells ? Number(p.reloading > 0) : reloading;
    this.tilt += (tilt - this.tilt) * (shells ? 1 - Math.exp(-16 * dt) : 1);
    m.hand.rotation.set(-this.kick * 0.12 + this.tilt * 0.7, 0, this.tilt * 0.5);
    if (m.body) {
      m.hold(gun, reloading);
      const moving = Math.min(1, speed / top);
      m.body.shinL.rotation.x = kneeBend(this.stride * way, moving); m.body.shinR.rotation.x = kneeBend(this.stride * way + Math.PI, moving);
      m.head.rotation.x = 0.12;
    } else m.armL.rotation.x = -1.45 + reloading * 0.5 + Math.sin(this.time * 14) * 0.12 * reloading;
    for (const id of WEAPON_ORDER) this.weapons[id].root.visible = id === this.world.weapon.id;

    this.deadFor = p.dead ? this.deadFor + dt : 0;
    m.root.rotation.x = p.dead ? -(Math.min(1, this.deadFor * 2.4) ** 2) * (Math.PI / 2) : 0;
    if (p.dead) m.root.position.y += Math.min(1, this.deadFor * 2.4) * 0.22;
    else if (this.roll) tumble(m.root, this.roll.age);

    this.eject();
    this.lightPlayer(showLaser);
  }

  private rev = 0; private biting = 0; private puff = 0;
  /** How hard the engine of the chainsaw works, from 0 to 1, and whether it is in somebody. Heard as well as seen. */
  get saw(): { rev: number; bites: boolean } { return { rev: this.rev, bites: this.biting > 0 }; }
  private runSaw(dt: number): void {
    const { world: w, weapons: { chainsaw } } = this, on = this.since < 0.14 && !w.player.dead, loading = w.player.reloading > 0;
    this.biting = Math.max(0, this.biting - dt); this.rev += ((on ? 1 : 0) - this.rev) * (1 - Math.exp(-(on ? 16 : 5) * dt));
    chainsaw.run?.(this.rev > 0.12 ? dt * 2.6 * this.rev : 0, loading ? 0 : 0.22 + 0.78 * this.rev);
    if (!dt || loading || w.player.dead || (this.puff -= dt * (0.6 + this.rev * 3)) > 0) return;
    this.puff = 0.3; const at = this.sawAt.set(0.05, 0.03, 0.42); this.player.hand.updateWorldMatrix(true, false); at.applyMatrix4(this.player.hand.matrixWorld); this.effects.plume(at.x, at.y - 0.5, at.z, 0.12 + 0.1 * this.rev);
  }
  private readonly sawAt = new THREE.Vector3();

  /** Height of the player's feet: on the ground, in a leap over water, or on a ladder. */
  private heroStands(): number {
    const { roll, climb, x, z } = this.world.player;
    if (climb) return this.stand(climb.x, climb.z) + climb.up;
    if (!roll?.leap) return this.stand(x, z) + this.polar.lift() + this.captain.lift();
    const { x0, z0, x1, z1 } = roll.leap, t = clamp(roll.done, 0, 1);
    return lerp(this.stand(x0, z0), this.stand(x1, z1), t) + 4 * LEAP.high * t * (1 - t);
  }

  /** Boxes jump in upright. */
  private plunge({ t }: { t: number }): void {
    this.player.root.position.y = 4 * 0.9 * t * (1 - t) * 1.6 - Math.max(0, t - 0.4) ** 1.6 * 11;
  }

  private rollOn(dt: number): void {
    const { roll } = this, { player: p } = this.world;
    if (!roll) return;
    roll.age += dt;
    // The shoulder meets the street.
    if (!roll.landed && roll.age > 0.24) { roll.landed = true; this.effects.dust(p.x, p.z, 1.1); this.shake = Math.max(this.shake, 0.08); }
    if (roll.age >= ROLL_SECONDS || p.dead) this.roll = null;
  }

  /** The body faces the aim, except in a roll, which it takes head first. */
  private bodyHeading(): number {
    const { heading, roll: jump } = this.world.player, { roll } = this;
    if (jump?.leap) return Math.atan2(jump.leap.x1 - jump.leap.x0, jump.leap.z1 - jump.leap.z0);
    return roll ? heading + angleDelta(heading, roll.heading) * rollShare(roll.age).turn : heading;
  }

  /** Call once the gun is where it is drawn. The shotgun keeps its case until the pump comes back. */
  private eject(): void {
    const gun = this.world.weapon.id, p = this.world.player, port = new THREE.Vector3();
    if (!this.spent || gun === 'flamethrower' || gun === 'chainsaw') { this.spent = 0; return; }
    if (this.since < ejectsAfter(gun, 1 / (WEAPONS[gun].fireRate * this.world.progression.stats.fireRate))) return;
    this.player.hand.updateWorldMatrix(true, false);
    for (; this.spent > 0; this.spent--) this.effects.eject(port.copy(PORTS[gun]).applyMatrix4(this.player.hand.matrixWorld), p.heading, gun, p.vx, p.vz);
  }

  private lightPlayer(showLaser: boolean): void {
    const p = this.world.player, sx = Math.sin(p.heading), sz = Math.cos(p.heading);
    // Hiding a light would recompile every material, so it is dimmed instead.
    this.torch.intensity = p.dead ? 0 : TORCH;
    const y = p.climb || p.roll?.leap || this.world.bear?.flood || this.world.captain ? this.heroStands() : this.base(p.x, p.z);
    this.torch.position.set(p.x + sx * 0.4, y + 1.9, p.z + sz * 0.4);
    this.torch.target.position.set(p.x + sx * 9, y + 0.4 + this.lean, p.z + sz * 9);
    this.bounce.position.set(p.x + sx * 0.7, y + 2.5, p.z + sz * 0.7 + 0.5);
    this.laser.visible = showLaser && !p.dead && !p.aiming && !this.roll && !p.climb && !p.roll?.leap;
    this.laser.position.set(p.x + sx * 0.9, y + GUN_HEIGHT, p.z + sz * 0.9);
    // It leaves under the barrel of the pistol, which is held higher than other guns, and ends where those of the others do.
    const long = Math.max(0.1, this.world.sightLength() - 0.9), end = long + 0.9, high = this.hero && this.world.weapon.id === 'pistol' ? this.weapons.pistol.carry?.y ?? 0 : 0;
    this.laser.position.y += high;
    this.laser.rotation.set(-Math.atan2(this.baseAhead(p.x + sx * end, p.z + sz * end) - y - high, long), p.heading, 0, 'YXZ');
    this.laser.scale.z = long;
    // From the end of the barrel of a gun that is lowered or carried low, to the same place.
    if (this.hero && this.drills[this.world.weapon.id] && this.world.weapon.id !== 'pistol') {
      const gun = this.weapons[this.world.weapon.id], from = this.laser.position, to = this.laserEnd.set(p.x + sx * end, this.baseAhead(p.x + sx * end, p.z + sz * end) + GUN_HEIGHT, p.z + sz * end);
      this.player.hand.updateWorldMatrix(true, false);
      from.set(0, gun.up - 0.02, gun.muzzle).applyMatrix4(this.player.hand.matrixWorld);
      to.sub(from);
      const flat = Math.max(0.1, to.x * sx + to.z * sz);
      this.laser.rotation.set(-Math.atan2(to.y, flat), flat > 0.1 ? Math.atan2(to.x, to.z) : p.heading, 0, 'YXZ');
      this.laser.scale.z = flat > 0.1 ? to.length() : 0.1;
    }
  }

  private actPlayer(dt: number, hero: PlayerBody): void {
    const p = this.world.player, m = this.player, gun = this.world.weapon.id, long = gun !== 'pistol', { carry } = this.weapons[gun];
    this.swing = Math.max(0, this.swing - dt);
    const ready = !p.dead && (!!p.aiming || this.swing > 0);
    this.aimed += (Number(ready) - this.aimed) * (1 - Math.exp(-(ready ? 20 : 12) * dt));
    for (const id of WEAPON_ORDER) this.weapons[id].root.visible = id === gun && this.aimed < 0.5;
    for (const id of THROWABLE_ORDER) this.throwing.held[id].visible = !!p.aiming && p.throwWait < 0.25 && this.aimed > 0.3 && id === p.throwable;
    if (p.dead) {
      this.heroFalls ??= this.collapse(hero.person, p.heading + Math.PI, 2, 1.3);
      m.hand.visible = false;
      this.heroFalls.update(dt, 0);
      return;
    }
    m.hand.visible = true;
    m.root.position.set(p.x, this.heroStands(), p.z);
    m.root.rotation.set(0, this.bodyHeading(), 0);
    this.kick = Math.max(0, this.kick - dt * 9);
    const reload = p.reloading > 0 ? Math.sin(this.world.reloadProgress * Math.PI) : 0, { action } = this.weapons[gun];
    let slid = action ? actionAt(gun, this.since, 1 / (WEAPONS[gun].fireRate * this.world.progression.stats.fireRate), this.world.weapon.mag === 0) : 0;
    const drill = hero.person.fingers ? this.drills[gun] : undefined;
    // Out of sight on a ladder or under a cover, he has it in his belt.
    if (this.inHand !== gun || p.climb || this.world.opening !== null) { this.inHand = gun; drill?.draw(); }
    const falls = !!drill && !p.ailing.active.ice && drill.update(dt, p.reloading > 0 ? this.world.reloadProgress : null, this.world.weapon.mag === 0);
    if (drill) slid = drill.slide(slid, ACTION[gun]!.travel);
    if (action) action.position.z = -slid;
    // Loading shell by shell, the gun stays tilted while the left hand goes back and forth.
    const { shells }: WeaponDef = WEAPONS[gun], tilt = shells ? Number(p.reloading > 0) : reload;
    this.tilt += (tilt - this.tilt) * (1 - Math.exp(-16 * dt));
    m.hand.position.set((long ? -0.1 : -0.03) + (carry?.x ?? 0), GUN_HEIGHT + (long ? 0.05 : 0.02) + (carry?.y ?? 0) + this.kick * 0.012, this.weapons[gun].hold - this.kick * (long ? 0.05 : 0.075));
    m.hand.rotation.set(-this.kick * (long ? 0.05 : 0.16) + this.tilt * TIP[gun][0], 0, this.tilt * TIP[gun][1]);
    if (drill) drill.place(m.hand, gun === 'pistol' ? this.ready.set(-0.03 + carry!.x, GUN_HEIGHT + 0.02 + carry!.y, this.weapons.pistol.hold) : this.ready.copy(m.hand.position), this.kick);
    this.showAilments(p.ailing, p.x, p.z, 0.3, 1.3, 0.75, dt, p.vx, p.vz);
    this.tint(hero.person.material, p.ailing);
    if (!p.ailing.active.ice) hero.pose(dt, { x: p.x, z: p.z, heading: p.heading, vx: p.vx, vz: p.vz, top: this.world.progression.stats.moveSpeed, weapon: gun, reload, kick: gun === 'pistol' && drill ? 0 : this.kick, drill, slid, time: this.time, aim: this.aimed, swing: this.swing > 0 ? Math.sin((1 - this.swing / SWING) ** 0.6 * Math.PI) ** 0.7 : 0 }, m.hand);
    if (this.roll) hero.roll(this.roll.age, m.hand);
    if (drill) { drill.carry(this.weapons[gun].magazine, m.hand, hero.wristL(this.wrist)); if (falls) dropMagazine(this.effects, m.hand, p.heading, p.vx, p.vz, gun); }
    const { ratking } = this.world, holder = ratking?.holder, deep = this.world.depthAt(p.x, p.z);
    if (p.climb) { m.hand.visible = false; m.root.position.y -= p.climb.up; climbLadder(m.root, hero.person, p.climb.up); }
    else if (p.roll?.leap) leapOver(m.root, hero.person, p.roll.done);
    else if (p.felled) { felled(m.root, hero.person, p.felled.t, p.felled.heading); if (this.waking !== null) m.hand.visible = !limp(hero.person, 1 - THREE.MathUtils.smoothstep(this.waking, WAKES.stands - 1, WAKES.stands)); }
    else if (p.hugged) { const by = this.world.zombies.find((z) => z.id === p.hugged!.id); if (by) hugged(m.root, hero.person, p.hugged.t, Math.atan2(by.x - p.x, by.z - p.z)); }
    else if (holder) held(m.root, hero.person, Math.atan2(holder.x - p.x, holder.z - p.z), ratking!.torn, this.time);
    else if (deep > 0.1 && !p.roll) wade(m.root, hero.person, dt, deep, Math.hypot(p.vx, p.vz), angleDelta(m.root.rotation.y, Math.atan2(p.vx, p.vz)));
    hero.seize(dt, !!p.ailing.active.electric, this.time, m.hand);
    if (p.ailing.active.electric) this.shake = Math.max(this.shake, 0.1);
    if (this.world.opening !== null && climbOut(m.root, hero.person, this.world.opening)) m.hand.visible = false;
    if (p.plunge) { if (jumpInto) jumpInto(m.root, hero.person, p.plunge.t, p.plunge, { x: p.plunge.mx, z: p.plunge.mz }); else this.plunge(p.plunge); }
    if (p.aiming) {
      const held = this.throwing.held[p.throwable];
      hero.person.bones.gripR.getWorldPosition(held.position);
      held.position.y += 0.05;
      held.rotation.set(-0.3, p.heading, 0);
      if (p.throwable === 'molotov' && held.visible && this.rng() < dt * 40) this.effects.tongue(held.position.x, held.position.y + 0.22 - this.base(held.position.x, held.position.z), held.position.z, 0.32, p.vx, p.vz);
    }
  }

  private citizen(root: THREE.Object3D, person: Person, z: Zombie): Citizen {
    return new Citizen(root, person, z, {
      litter: this.litter, floor: (x, y) => this.floor(x, y), gap: (x, y) => Math.hypot(this.world.player.x - x, this.world.player.z - y),
      jet: (x, y, at, heading, share) => { if (this.near({ x, z: at }, 20, 16) && this.rng() < 0.35 + share * 0.4) this.effects.jet(x, y, at, heading, 0.5 + share * 0.9); },
      scrape: (x, at) => { if (this.rng() < 0.3) this.effects.scrape(x, 0.08, at, 0, 3); },
    });
  }

  private carny(root: THREE.Object3D, person: Person, z: Zombie): Carny { return new Carny(root, person, z, { litter: this.litter, floor: (x, y) => this.floor(x, y) }); }

  private beast({ dog, gator, deer, rat, ghoul, glutton, crab, zoo }: ZombieModel, z: Zombie): BeastBody | undefined {
    if (crab) return new CrabBody(crab, z.id);
    if (zoo) return zooBody(zoo, z.id, (x, y) => this.floor(x, y), (id) => { const { x, z: y, heading, held } = this.world.player; return held?.by === id ? { x, z: y, heading, shaken: held.shaken } : null; });
    if (ghoul) return new GhoulBody(ghoul, z.id);
    if (glutton) return new GluttonBody(glutton, z.id, (what, x, y, at, heading) => this.belly(what, x, y, at, heading));
    if (dog) return new DogBody(dog, z.id, ZOMBIES[z.kind].speed);
    if (deer) return new DeerBody(deer, z.id);
    if (rat) return new RatBody(rat, z.id, ZOMBIES.rat.speed);
    return gator && new GatorBody(gator, z.id, (x, y) => (this.world.wet(x, y) > 0.3 ? CREEK.bed - CREEK.water : 0));
  }

  /** What a glutton's belly throws out. `y` is above the floor. */
  private belly(what: 'seep' | 'burst' | 'drip', x: number, y: number, z: number, heading: number): void {
    if (!this.near({ x, z }, 22, 18)) return;
    if (what === 'drip') { this.effects.splash(x, y, z, heading, 3, 1, 0.3, 0x3a0a0c); return; }
    if (what === 'seep') { this.effects.wound(x, y, z, heading, 0.35); return; }
    this.effects.gush(x + Math.sin(heading) * 0.9, z + Math.cos(heading) * 0.9, 2);
    this.effects.meatFrom(x, y, z, heading, 0.9, 46, 6.5);
    for (let i = 0; i < 5; i++) this.effects.wound(x, y + 0.2 * (this.rng() - 0.5), z, heading + (this.rng() - 0.5) * 1.6, 1.5);
    this.shake = Math.max(this.shake, 0.55);
  }

  /** Makes the body of one of the dead, dressed for where it lives, and puts it into the street. */
  private dress(z: Zombie, crew: LevelDef['crew'], rng: () => number): ZombieView {
    const model = makeZombie(z.kind, rng, crew);
    const view: ZombieView = { model, late: 0, moved: 0, hound: this.beast(model, z), body: model.person && z.kind !== 'crawler' ? new ZombieBody(model.person, GAIT[z.kind] ?? PARK_GAIT[z.kind] ?? DOCK_GAIT[z.kind] ?? z.kind, z.id, ZOMBIES[z.kind].speed) : undefined, stride: rng() * 6, flash: 0, lastX: z.x, lastZ: z.z, thrown: false, swing: new THREE.Vector3() };
    this.dynamic.add(model.root); sortShadows(model.root);
    if (model.person && isCitizen(z, crew)) view.city = this.citizen(model.root, model.person, z);
    else if (model.person && isDockFolk(z)) view.city = new Docker(model.root, model.person, z);
    else if (model.person && isCarny(z, crew)) { view.city = this.carny(model.root, model.person, z); view.rides = z.state === 'rides'; }
    return view;
  }

  /** Where the bodies of the dead are, with all that they carry and drop. */
  get bodies(): THREE.Object3D { return this.dynamic; }

  /** One of the dead by itself, for the gallery. The street's own rules pose it, and whoever asked for it moves `z` about. The same `seed` gives the same body. */
  exhibit(z: Zombie, crew: LevelDef['crew'], seed: number): Exhibited {
    const view = this.dress(z, crew, makeRng(seed)), { model } = view;
    let corpse: Corpse | null = null;
    return {
      root: model.root, tall: TALL[z.kind] ?? 1.95,
      pose: (dt) => {
        this.time += dt;
        this.focus.set(z.x, 0, z.z);
        this.litter.update(dt);
        if (corpse) { corpse.age += dt; this.lie(corpse, dt, Infinity); } else this.poseZombie(z, view, dt);
      },
      fall: (heading, push) => {
        view.city?.die({ heading, push });
        corpse = { model, hound: view.hound, fall: model.person && this.collapse(model.person, heading, push, 1.25), crawler: z.kind === 'crawler', age: 0, vx: Math.sin(heading) * push * 0.7, vz: Math.cos(heading) * push * 0.7, spin: 0.6 };
      },
      remove: () => { (view.city as Carny | undefined)?.gone?.(); this.discard(model); },
    };
  }

  private updateZombies(dt: number): void {
    const alive = new Set<number>();
    let swarms = false;
    wakes.length = 0;
    for (const z of this.world.zombies) {
      if (z.kind === 'colossus') { this.showAilments(z.ailing, z.x, z.z, 1.6, 2.6, 1.7, dt * 2.5); continue; }
      if (z.kind === 'hauler') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 0.9, 3.8, 1.5, dt * 2.5); continue; }
      if (z.kind === 'attendant') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 1.4, 4, 1.9, dt * 2.5); continue; }
      if (z.kind === 'pumper') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 0.4, 1.7, 1, dt); continue; }
      if (z.kind === 'anchor') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 0.4, 2, 1, dt); continue; }
      if (z.kind === 'captain') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 0.7, 3.4, 1.4, dt * 2.5); continue; }
      if (z.kind === 'polar') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 1.5, 2.8, 1.8, dt * 2.5); continue; }
      if (z.kind === 'ringmaster') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 0.4, 2.2, 1, dt); continue; }
      if (z.kind === 'elephant') { if (!z.under) this.showAilments(z.ailing, z.x, z.z, 1.5, 3.4, 1.8, dt * 3); continue; }
      if (z.kind === 'clowncar') { this.showAilments(z.ailing, z.x, z.z, 0.8, 1.6, 1.2, dt * 1.5); continue; }
      if (z.kind === 'rattail' || z.kind === 'newsgear' || z.kind === 'ringgear') continue;
      if (z.kind === 'ratking' || z.kind === 'ratmass') { const whole = z.kind === 'ratking'; if (!z.under) this.showAilments(z.ailing, z.x, z.z, whole ? 1.2 : 0.8, whole ? 3.2 : 1.8, whole ? 1.7 : 1.1, dt * (whole ? 2.5 : 1.5)); continue; }
      if (z.kind === 'roaches') { this.showAilments(z.ailing, z.x, z.z, 0.7, 0.15, 0.5, dt); swarms = true; continue; }
      alive.add(z.id);
      let view = this.zombies.get(z.id);
      if (!view) this.zombies.set(z.id, (view = this.dress(z, this.world.level.crew, this.rng)));
      if (view.rides && z.state !== 'rides' && view.model.person) { view.rides = false; view.city = isCarny(z, this.world.level.crew) ? this.carny(view.model.root, view.model.person, z) : undefined; }
      this.poseZombie(z, view, dt);
      if (view.body?.landed) this.footfall(z, view.body);
      if (z.climb !== undefined) {
        const { root, person } = view.model;
        if (climbOver && person) climbOver(root, person, z.climb, WALL.high, WALL.deep);
        else { const k = z.climb, back = WALL.deep * (1 - k); root.position.x -= Math.sin(z.heading) * back; root.position.z -= Math.cos(z.heading) * back; root.position.y += k < 0.6 ? lerp(-1.7, WALL.high, k / 0.6) : lerp(WALL.high, 0, (k - 0.6) / 0.4); }
      }
      this.stir(z, view, dt);
      if (z.under) continue;
      const { radius, speed } = ZOMBIES[z.kind], going = z.state === 'chase' ? speed * 0.85 * pace(z.ailing) : 0;
      this.showAilments(z.ailing, z.x, z.z, radius * 0.7, (LOW[z.kind] ?? 0.8) * 1.5, 0.45 + radius, dt, Math.sin(z.heading) * going, Math.cos(z.heading) * going);
      this.tint(view.model.material, z.ailing);
    }
    if (swarms) this.roaches ??= new Roaches(this.scene, (x, y) => Math.max(this.floor(x, y), this.world.level.sewer ? WATER : -Infinity));
    this.roaches?.update(dt, this.world.zombies, this.world.player);
    for (const [id, view] of this.zombies) {
      if (alive.has(id)) continue;
      (view.city as Carny | undefined)?.gone?.(); this.discard(view.model);
      this.zombies.delete(id);
    }
  }

  /** A heavy foot comes down. Whoever plays the sounds takes `footfalls` from here. */
  private footfall(z: Zombie, body: ZombieBody): void {
    const at = body.landed!, heavy = TREADS[z.kind], sin = Math.sin(z.heading), cos = Math.cos(z.heading);
    body.landed = null;
    if (!heavy || z.under || z.climb !== undefined || z.state === 'down' || !this.near(z, 20, 16)) return;
    const x = z.x + sin * at.ahead + cos * at.left, y = z.z + cos * at.ahead - sin * at.left;
    this.footfalls.push({ x, z: y, heavy });
    if (this.world.wet(x, y) < 0.05) this.effects.tread(x, y, heavy);
  }

  /** What a body does to the water it is in: a wake above one that swims under it, and splashes round one that wades. */
  private stir(z: Zombie, view: ZombieView, dt: number): void {
    const { woods } = this.world.level;
    if (!woods || !this.near(z, 22, 18)) return;
    if (z.kind === 'gator') {
      const near = clamp(1.4 - Math.hypot(z.x - this.world.player.x, z.z - this.world.player.z) / 14, 0, 1);
      // Lying still it gives itself away only by a faint ring, and only from close by.
      const want = !z.under ? 0 : z.state === 'idle' ? 0.25 * near : 1;
      view.wake = (view.wake ?? 0) + (want - (view.wake ?? 0)) * (1 - Math.exp(-(want ? 3.5 : 6) * dt));
      if (view.wake > 0.03) wakes.push({ x: z.x, z: z.z, heading: z.heading, strength: view.wake });
      if (z.under) return;
    }
    if (this.world.wet(z.x, z.z) < 0.3) return;
    const speed = z.state === 'charge' ? 3 : z.state === 'leap' ? 3 : z.state === 'surface' ? 2 : z.state === 'chase' ? 0.7 : 0;
    if (this.rng() < dt * speed * 6) for (const o of parts(z)) this.effects.water(o.x, -CREEK.water, o.z, 0.16 + speed * 0.05);
  }

  /**
   * What the elements do to a body or object, `spread` metres around its middle and up to `tall` high. `size` is that of its flames.
   * Buildup shows as a few embers, drops, sparks or flakes, and an ailment as many.
   */
  private showAilments({ buildup, active }: Ailing, x: number, z: number, spread: number, tall: number, size: number, dt: number, vx = 0, vz = 0): void {
    if (!this.near({ x, z }, 22, 18)) return;
    for (const id of ELEMENT_IDS) {
      const rate = active[id] ? (id === 'fire' ? 34 : id === 'ice' ? 6 : 16) : buildup[id] > 0.15 ? buildup[id] * 9 : 0;
      if (!rate || this.rng() > dt * rate) continue;
      const a = this.rng() * 6.28, d = this.rng() * spread, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, y = 0.1 + this.rng() * tall;
      if (id === 'fire') { if (active.fire) this.effects.tongue(px, y, pz, size, vx, vz); else this.effects.ember(px, y, pz); }
      else if (id === 'acid') this.effects.splash(px, y, pz, a, 1, active.acid ? 2 : 1, 0.6, 0x5a6e1c);
      else this.effects.motes(px, y, pz, id === 'electric' && active.electric ? 2 : 1, id === 'electric' ? 0x4f8cff : 0xcdeaff);
    }
  }

  /** Frost creeps over a body as ice builds up, and acid leaves it green. */
  private tint(material: Paint, { buildup, active }: Ailing): void {
    const cold = active.ice ? 1 : buildup.ice * 0.6, sour = active.acid ? 0.4 : 0, lit = active.electric ? 0.012 + 0.09 * this.rng() ** 3 : 0;
    let plain = this.plain.get(material);
    if (!plain) {
      if (!cold && !sour && !lit) return;
      this.plain.set(material, (plain = material.color.clone()));
    }
    material.color.copy(plain).lerp(FROST, cold * 0.85).lerp(SOUR, sour);
    material.emissive.copy(FROST).multiplyScalar(cold * 0.09);
    if (lit) { material.emissive.r += lit * 0.12; material.emissive.g += lit * 0.4; material.emissive.b += lit; }
  }

  private updateObjects(dt: number): void {
    this.wrecks.update(dt, this.effects);
    for (const { nest, gone } of this.nests.values()) if (gone && gone < 6) nest.burst(gone / 0.8);
    for (const n of this.nests.values()) { if (n.gone) n.gone += dt; if (n.gone < 1.2 && this.near({ x: n.nest.group.position.x, z: n.nest.group.position.z }, 24, 18)) n.nest.idle(this.time); }
    // What a boss left behind goes with its piece of the bridge.
    if (this.world.span || this.world.hauler || this.world.attendant || this.world.pumper || this.world.anchor || this.world.ringmaster || this.world.bear || this.world.captain) for (const [id, model] of this.barrels) if (!this.world.objects.some((o) => o.id === id)) { this.dynamic.remove(model); this.barrels.delete(id); }
    for (const o of this.world.objects) {
      if (explosive(o.prop) && !this.barrels.has(o.id)) {
        const model = o.prop === 'powerunit' ? makePowerUnit() : makeExplosive(o.prop as ExplosiveId);
        model.position.set(o.x, this.floor(o.x, o.z), o.z);
        model.rotation.y = o.shape.kind === 'box' ? Math.atan2(o.shape.sin, o.shape.cos) : o.id * 2.4;
        this.barrels.set(o.id, model);
      }
      if (nesting(o.prop)) {
        let n = this.nests.get(o.id);
        if (!n) {
          n = { nest: o.prop === 'crabtrap' ? makeTrap(o.id) : makeNest(o.id), gone: 0 };
          n.nest.group.position.set(o.x, this.floor(o.x, o.z), o.z);
          this.nests.set(o.id, n);
        }
        n.nest.hit(clamp(o.health / (PROPS[o.prop] as PropDef).harm!.health, 0, 1));
      }
      if (shocking(o.prop)) { const [whole, broken] = this.barrels.get(o.id)!.children; broken.visible = live(o); whole.visible = !broken.visible; }
      const { shape } = o, long = shape.kind === 'box' ? Math.max(shape.hx, shape.hz) : shape.r, tall = shape.low ? 0.6 : o.prop === 'tree' ? 2.4 : 1.3;
      // Big things need several fires to look alight from end to end.
      for (let i = 0; i < Math.max(1, Math.round(long)); i++) {
        const k = shape.kind === 'box' ? (this.rng() * 2 - 1) * 0.85 : 0, along = shape.kind === 'box' && shape.hx > shape.hz;
        const ox = shape.kind === 'box' ? (along ? shape.cos * shape.hx : shape.sin * shape.hz) * k : 0, oz = shape.kind === 'box' ? (along ? -shape.sin * shape.hx : shape.cos * shape.hz) * k : 0;
        this.showAilments(o.ailing, o.x + ox, o.z + oz, 0.5, tall, 1.1, dt);
      }
    }
    for (const o of this.barrels.values()) this.attend(o);
    for (const { nest } of this.nests.values()) this.attend(nest.group);
  }

  /** The place in the street of one of a power unit's terminals. */
  private terminal(unit: THREE.Object3D, i: number): THREE.Vector3 {
    unit.updateMatrixWorld();
    return new THREE.Vector3(...TERMINALS[i]).applyMatrix4(unit.matrixWorld);
  }

  private drawBolts(dt: number): void {
    const { bolts, world, time } = this, near = (o: Spot) => this.near(o, 22, 18);
    const luck = (n: number) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };
    bolts.begin(this.camera, time);
    for (const o of world.objects) {
      const shocks = shocking(o.prop), unit = this.barrels.get(o.id);
      if (!shocks || !unit || !near(o)) continue;
      const tips = [0, 1, 2, 3].map((i) => this.terminal(unit, i));
      if (!live(o)) {
        // Now and then the whole one hums over, which shows what it is.
        const beat = Math.floor(time * 5) + o.id * 7;
        if (luck(beat) < 0.05) bolts.through([tips[0], tips[2]], { width: 0.16, jag: 0.2, seed: beat, power: 0.5 });
        continue;
      }
      for (let i = 0; i < 9; i++) {
        // Each keeps its aim for a moment, then dies and strikes elsewhere.
        const turn = time * (3.5 + luck(i + o.id) * 4) + luck(i * 3.3), beat = Math.floor(turn) + i * 101 + o.id * 13, age = turn - Math.floor(turn);
        if (age > 0.35 + luck(beat + 0.1) * 0.5) continue;
        const from = tips[Math.floor(luck(beat + 0.2) * 4)];
        if (i < 2) { bolts.through([from, tips[(tips.indexOf(from) + 1 + i) % 4]], { width: 0.26, jag: 0.24, seed: beat, forks: 1 }); continue; }
        const a = luck(beat + 0.3) * 6.28, far = 1.2 + luck(beat + 0.4) * (shocks.radius - 1.2), ground = i < 7, x = o.x + Math.sin(a) * far, z = o.z + Math.cos(a) * far;
        const to = new THREE.Vector3(x, this.floor(x, z) + (ground ? 0.03 : 1 + luck(beat + 0.5) * 1.8), z);
        bolts.through([from, to], { width: ground ? 0.34 : 0.26, jag: 0.17, seed: beat, forks: 2, power: ground ? 1.1 : 0.8, fades: !ground });
        if (ground && this.rng() < dt * 16) { this.effects.arc(x, 0.08, z, 0.4, this.rng() < 0.3 ? 4 : 0); if (this.rng() < 0.04) this.effects.scorch(x, z); }
      }
    }
    this.leaps = this.leaps.filter((l) => (l.age += dt) < 0.24);
    for (const l of this.leaps) {
      // It stays on a body that moves.
      const at = l.victim ? world.zombies.find((z) => z.id === l.victim) : world.player, kind = l.victim ? (at as Zombie | undefined)?.kind : undefined, { x, z } = at ?? l;
      const to = new THREE.Vector3(x, this.base(x, z) + ((kind && LOW[kind]) ?? (kind === 'colossus' || kind === 'hauler' || kind === 'attendant' ? 2.3 : 1.15)), z);
      for (let i = 0; i < 2; i++) bolts.through([l.from, to], { width: 0.42 - i * 0.12, jag: 0.15, seed: l.victim + i * 5, forks: 2, power: 1.5 * (1 - l.age / 0.3) });
    }
    this.discharges = this.discharges.filter((d) => (d.age += dt) < 0.55);
    for (const d of this.discharges) for (let i = 0; i < 13; i++) {
      const beat = i + Math.floor(d.age * 9) * 17, a = luck(beat) * 6.28, far = d.radius * (0.5 + luck(beat + 0.4) * 0.5), x = d.x + Math.sin(a) * far, z = d.z + Math.cos(a) * far;
      bolts.through([new THREE.Vector3(d.x, this.base(d.x, d.z) + 0.8, d.z), new THREE.Vector3(x, this.floor(x, z) + (i % 3 ? 0.05 : 1.8), z)], { width: 0.5, jag: 0.16, seed: beat, forks: 2, power: 2 * (1 - d.age / 0.55) });
    }
    const p = world.player;
    if (p.ailing.active.electric && !p.dead) this.shootThrough(this.hero ? { person: this.hero.person } : { model: this.player }, 0, dt);
    for (const z of world.zombies) if ((ZOMBIES[z.kind] as ZombieDef).boss && z.ailing.active.electric) {
      const ways = z.kind === 'polar' ? this.polar.currents() : z.kind === 'captain' ? this.captain.currents() : z.kind === 'ratking' || z.kind === 'ratmass' || z.kind === 'rattail' ? this.ratking.wires(z.id) : z.kind === 'anchor' ? this.anchor.currents() : z.kind === 'ringmaster' || z.kind === 'elephant' ? this.ring.currents(z.id) : z.kind === 'newsgear' || z.kind === 'ringgear' ? [] : z.kind === 'pumper' ? this.pumper.wires() : z.kind === 'attendant' ? this.attendant.wires() : z.kind === 'hauler' ? this.hauler.wires() : this.boss.wires(z), turn = Math.floor(time * 9);
      for (let i = 0; i < 3; i++) if (ways.length) bolts.through(ways[(turn + i) % ways.length], { width: 0.42, jag: 0.22, bend: 0.06, over: 0.7, seed: z.id + i * 9, forks: 3, power: i ? 0.9 : 1.5 });
    }
    for (const z of world.zombies) { const view = this.zombies.get(z.id); if (view && z.ailing.active.electric && near(z)) this.shootThrough(view.model.person ? { person: view.model.person } : { model: view.model, hound: view.hound }, z.id, dt); }
    for (const s of this.anchor.shocks(time)) bolts.through(s.way, { width: s.width, jag: 0.14, seed: s.seed, forks: 2, power: s.power });
    const shocks = this.ratking.shocks();
    if (shocks) shocks.ways.forEach((way, i) => bolts.through(way, { width: 0.36, jag: 0.06, seed: i * 7 + Math.floor(time * 18), forks: 0, power: shocks.power }));
    bolts.end();
  }

  /** Current running through a body, from limb to limb. */
  private shootThrough({ person, model, hound }: { person?: Person; hound?: BeastBody; model?: Pick<ZombieModel, 'root' | 'torso' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'body'> }, seed: number, dt: number): void {
    const root = person?.root ?? model!.root, of = (o: THREE.Object3D, x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld);
    root.updateMatrixWorld(true);
    let ways: THREE.Vector3[][];
    if (person) {
      const { bones: b } = person, crown = of(b.head, 0, 0.16, 0.05);
      const arm = (S: 'L' | 'R') => [of(b[`grip${S}`]), of(b[`fore${S}`]), of(b[`arm${S}`]), of(b.chest)], leg = (S: 'L' | 'R') => [of(b.hips), of(b[`thigh${S}`]), of(b[`calf${S}`]), of(b[`foot${S}`])];
      ways = [[...arm('L'), ...leg('R')], [...arm('R'), ...leg('L')], [crown, of(b.neck), of(b.chest), of(b.hips), ...leg('L').slice(1)], [...arm('L'), ...arm('R').reverse().slice(1)], [crown, of(b.neck), ...arm('R').reverse()]];
    } else if (hound) {
      ways = hound.chains.map((way) => way.map((o) => of(o)));
    } else {
      const m = model!, { body } = m, belly = of(m.torso, 0, 0.12), chest = of(m.torso, 0, 0.42), crown = of(m.head, 0, 0.2);
      const arm = (S: 'L' | 'R') => [of(body ? body[`fore${S}`] : m[`arm${S}`], 0, -0.26), of(m[`arm${S}`], 0, body ? -body.upper : -0.2), of(m[`arm${S}`])], leg = (S: 'L' | 'R') => [of(m[`leg${S}`]), body ? of(body[`shin${S}`]) : of(m[`leg${S}`], 0, -0.4), body ? of(body[`shin${S}`], 0, -0.38) : of(m[`leg${S}`], 0, -0.8)];
      ways = [[...arm('L'), chest, belly, ...leg('R')], [...arm('R'), chest, belly, ...leg('L')], [crown, chest, belly, ...leg('R')], [...arm('L'), chest, ...arm('R').reverse()]];
    }
    const small = root.scale.y < 0.9 || !!hound, turn = Math.floor(this.time * 9), look: Omit<Bolt, 'seed'> = { width: small ? 0.17 : 0.24, jag: 0.26, bend: 0.06, over: 0.42 };
    // The path changes a few times a second, and there are always two at once.
    for (let i = 0; i < 2; i++) this.bolts.through(ways[(turn + i * 2 + seed) % ways.length], { ...look, seed: seed + i * 9, forks: 2, power: i ? 0.75 : 1.2 });
    if (this.rng() < dt * 14) {
      // It leaves by the feet.
      const way = ways[turn % ways.length], end = way[way.length - 1], x = end.x + (this.rng() - 0.5) * 0.9, z = end.z + (this.rng() - 0.5) * 0.9;
      this.effects.arc(x, 0.06, z, 0.3, this.rng() < 0.4 ? 3 : 0);
    }
  }

  /** Blackens a ruined object. It is part of a larger mesh, so this finds the corners that lie within its outline. */
  private char(o: StreetObject): void {
    for (const block of this.scenery) for (const mesh of block.children) {
      if (!(mesh instanceof THREE.Mesh) || mesh.material === glow) continue;
      const at = mesh.geometry.getAttribute('position'), colors = mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colors) continue;
      // Most of a level is far from it, and looking through every corner there stops the game for a moment.
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const { center, radius } = mesh.geometry.boundingSphere!;
      if (Math.abs(center.x - o.x) > radius + 7 || Math.abs(center.z - o.z) > radius + 7) continue;
      const reach = o.prop === 'tree' ? 1.8 : 0.12;
      // Straight from the lists, as there may be a million corners.
      const spots = at instanceof THREE.BufferAttribute && at.array instanceof Float32Array ? at.array : Float32Array.from({ length: at.count * 3 }, (_, i) => at.getComponent((i / 3) | 0, i % 3)), tints = colors.array as Float32Array, found: number[] = [], { x: ox, z: oz } = o;
      for (let i = 0, n = at.count * 3; i < n; i += 3) {
        const x = spots[i], z = spots[i + 2];
        if (x - ox > 7 || ox - x > 7 || z - oz > 7 || oz - z > 7 || distanceTo(o.shape, x, z) > reach) continue;
        found.push(i / 3);
      }
      if (!found.length) continue;
      const size = colors.itemSize, from = found[0] * size, end = (found[found.length - 1] + 1) * size;
      this.unburnt.push({ colors, from, was: tints.slice(from, end) });
      for (const i of found) { tints[i * size] *= 0.12; tints[i * size + 1] *= 0.11; tints[i * size + 2] *= 0.1; }
      colors.addUpdateRange(from, end - from); colors.needsUpdate = true;
    }
  }

  private poseZombie(z: Zombie, view: ZombieView, dt: number): void {
    const { model: m } = view, def: ZombieDef = ZOMBIES[z.kind], t = this.time + z.id;
    m.root.position.set(z.x, Math.max(this.floor(z.x, z.z), z.kind === 'rat' && this.world.ratking ? this.world.ratking.level(Math.hypot(z.x - this.world.ratking.den.x, z.z - this.world.ratking.den.z)) - 0.14 : -Infinity), z.z); // Rats swim.
    m.root.rotation.set(0, z.heading, 0, 'YXZ');
    const flat = z.state === 'down' && !view.city?.lies(z) ? floored(z) : 0;
    if (flat && !view.hound && z.kind !== 'crawler') layDown(m.root, flat, z.heading);
    // A frozen body holds the pose it was caught in.
    if (z.ailing.active.ice) { view.lastX = z.x; view.lastZ = z.z; view.city?.hold(); return; }
    const moved = Math.min(0.2, Math.hypot(z.x - view.lastX, z.z - view.lastZ));
    if (view.body) { 
      view.lastX = z.x; view.lastZ = z.z; view.late += dt; view.moved += moved;
      // Out of sight they only need to be posed now and then.
      if (this.near(z, 20, 16) || view.late > 0.12) { view.body.pose(view.late, z, def, view.moved, this.time, flat); if (!flat) view.city?.pose(view.late, z, def, view.moved, this.time); view.late = view.moved = 0; } else if (!flat) view.city?.hold();
      if (def.bursts) {
        const k = z.state === 'windup' ? 1 - clamp(z.timer / def.windup, 0, 1) : 0;
        m.person!.swell.value = k * k * (0.9 + 0.1 * Math.sin(k * k * 46)) + (k ? 0 : 0.06 + 0.06 * Math.sin(t * 2.2));
      }
      return;
    }
    if (view.hound) { view.lastX = z.x; view.lastZ = z.z; view.hound.pose(dt, z, def, moved, this.time); if (flat) view.hound.tip(flat); return; }
    view.stride += moved * (z.kind === 'matron' ? 3.8 : 2.6);
    view.lastX = z.x; view.lastZ = z.z;
    const seized = (view.grip ??= new Grip()).update(dt, !!z.ailing.active.electric);
    if (z.kind === 'crawler') { this.poseCrawler(z, view, seized); if (!m.person) seizeModel(m, seized, this.time, z.id, true); this.flashHit(view, dt); return; }
    const swing = Math.sin(view.stride) * (z.kind === 'runner' ? 0.68 : z.kind === 'walker' ? 0.4 : 0.3) * (z.state === 'chase' ? 1 : 0.15);
    m.legL.rotation.x = swing; m.legR.rotation.x = -swing;

    // Arms hang while idle, reach out in a chase, rise and slam down in an attack.
    let reach = z.state === 'idle' ? -0.15 : z.kind === 'matron' ? -0.65 : -1.3, lean = z.state === 'idle' ? 0.12 : 0.24;
    if (z.state === 'windup') {
      const k = 1 - clamp(z.timer / def.windup, 0, 1);
      reach = lerp(-1.3, -2.7, k); lean = lerp(0.24, -0.22, k);
    } else if (z.state === 'recover') {
      const k = clamp(z.timer / def.recover, 0, 1);
      reach = lerp(-1.3, -0.7, k); lean = lerp(0.24, 0.55, k);
    }
    const ease = 1 - Math.exp(-18 * dt);
    m.armL.rotation.x += (reach + Math.sin(t * 2.1) * 0.14 - m.armL.rotation.x) * ease;
    m.armR.rotation.x += (reach + Math.sin(t * 2.6 + 1) * 0.14 - m.armR.rotation.x) * ease;
    m.torso.rotation.x += (lean - m.torso.rotation.x) * ease;
    m.torso.rotation.z = Math.sin(t * 1.7) * 0.07;
    m.head.rotation.z = Math.sin(t * 1.3) * 0.22;
    if (m.body) {
      // No two shamble alike: one arm trails, one leg drags.
      const odd = (z.id * 7) % 5 / 5, chase = z.state !== 'idle', swinging = z.state === 'windup' || z.state === 'recover';
      m.body.shinL.rotation.x = kneeBend(view.stride, chase ? 1 : 0.2); m.body.shinR.rotation.x = kneeBend(view.stride + Math.PI, chase ? 0.35 + odd : 0.2);
      m.body.foreL.rotation.x = swinging ? -0.25 : (chase ? -0.6 : -0.3) - odd * 0.6;
      m.body.foreR.rotation.x = swinging ? -0.25 : (chase ? -1.1 : -0.45) + odd * 0.6;
      if (chase && !swinging) m.armR.rotation.x += (0.15 + odd * 0.8) * ease;
      m.armL.rotation.z = 0.1; m.armR.rotation.z = -0.1 - odd * 0.12;
      m.head.rotation.x = chase ? -0.12 : 0.35;
      m.head.rotation.z = (odd - 0.4) * 0.7;
      m.torso.rotation.z = (0.4 - odd) * 0.22;
      m.root.rotation.z = Math.sin(view.stride) * 0.05;
    }
    this.flashHit(view, dt);
    if (!def.bursts) { seizeModel(m, seized, this.time, z.id, false); return; }
    if (m.body) {
      // Arms rest on the belly instead of inside it.
      m.armL.rotation.z = 0.5; m.armR.rotation.z = -0.5;
    }
    if (z.kind === 'matron') this.waddle(z, view, dt);
    if (z.state === 'windup') this.spasm(m, 1 - clamp(z.timer / def.windup, 0, 1), z);
    seizeModel(m, seized, this.time, z.id, false);
  }

  /** Rocks from foot to foot under her own weight, and lets her fat follow a moment later. */
  private waddle(z: Zombie, view: ZombieView, dt: number): void {
    const { model: m, stride, swing } = view, going = z.state === 'chase' ? 1 : 0, side = Math.sin(stride);
    m.root.rotation.z = side * 0.085 * going;
    m.torso.rotation.z = -side * 0.06 * going + Math.sin(this.time * 0.9 + z.id) * 0.025;
    m.torso.rotation.y = side * 0.1 * going;
    m.head.rotation.z = side * 0.05 * going + Math.sin(this.time * 0.7 + z.id) * 0.08;
    if (!m.sway || dt <= 0) return;
    const shaking = z.state === 'windup' ? 0.03 : 0, t = this.time * 21 + z.id;
    const x = side * 0.02 * going + Math.sin(t) * shaking, y = Math.cos(stride * 2) * 0.018 * going + Math.sin(t * 1.3) * shaking;
    swing.x += ((x - m.sway.x) * 160 - swing.x * 5) * dt;
    swing.y += ((y - m.sway.y) * 160 - swing.y * 5) * dt;
    swing.z += (-m.sway.z * 160 - swing.z * 5) * dt;
    m.sway.addScaledVector(swing, dt).clampLength(0, 0.07);
  }

  private flashHit(view: ZombieView, dt: number): void {
    view.flash = Math.max(0, view.flash - dt * 9);
    // Only the acid inside a swelling body lights it up. Hits show as blood and movement.
    view.model.material.emissive.setRGB(0, 0, 0);
  }

  /** On hands and knees, each hand moving with the opposite knee. The model itself stands upright. */
  private poseCrawler(z: Zombie, view: ZombieView, seized: number): void {
    const { model: m } = view, flying = z.state === 'thrown', step = view.stride * 3.4 + z.id, amount = z.state === 'chase' ? 1 : 0.2;
    if (view.thrown && !flying) this.effects.stain(z.x, z.z, 0.3 + this.rng() * 0.2);
    view.thrown = flying;
    // Bites by rearing up and dropping on its prey.
    const bite = z.state === 'windup' ? 1 - clamp(z.timer / ZOMBIES.crawler.windup, 0, 1) : 0, twist = Math.sin(step) * 0.1 * amount;
    if (m.person) {
      const k = flying ? 1 - clamp(z.timer / BROOD.flight, 0, 1) : 1;
      crawl(m.person, { step, going: amount, bite, seized, flung: flying ? 1 - k * k : 0, time: this.time, seed: z.id });
      if (!flying) return;
      // Tumbles through the air with its limbs flung out.
      m.root.position.y = this.base(z.x, z.z) + lerp(1.05, 0, k) + 4 * k * (1 - k) * 0.8; m.root.rotation.x = (1 - k) * (z.id % 2 ? 5 : -5);
      if (this.rng() < 0.5) this.effects.splash(z.x, m.root.position.y + 0.2, z.z, z.heading, Math.PI, 1, 1.5);
      return;
    }
    m.root.position.y += CRAWLING;
    m.root.scale.setScalar(CRAWLER_SCALE);
    m.root.rotation.set(0, z.heading, 0, 'YXZ');
    m.torso.rotation.set(1.22 - bite * 0.6, 0, twist);
    m.head.rotation.set(-0.95 + bite * 0.35, 0, Math.sin(this.time * 3 + z.id * 2) * 0.12);
    m.armL.rotation.set(-1.2 + Math.sin(step) * 0.5 * amount - bite * 0.9, 0, 0.14);
    m.armR.rotation.set(-1.2 - Math.sin(step) * 0.5 * amount - bite * 0.9, 0, -0.14);
    m.legL.rotation.set(-0.25 - Math.sin(step) * 0.45 * amount, 0, 0.12);
    m.legR.rotation.set(-0.25 + Math.sin(step) * 0.45 * amount, 0, -0.12);
    if (m.body) {
      m.body.foreL.rotation.x = m.body.foreR.rotation.x = -0.25;
      m.body.shinL.rotation.x = m.body.shinR.rotation.x = 1.55;
    }
    if (!flying) return;
    // Tumbles through the air with its limbs flung out.
    const k = 1 - clamp(z.timer / BROOD.flight, 0, 1), flail = Math.sin(this.time * 30 + z.id) * 0.5;
    const up = lerp(0.9, CRAWLING, k) + 4 * k * (1 - k) * 0.8;
    m.root.position.y = up + this.base(z.x, z.z);
    m.root.rotation.x = (1 - k) * (z.id % 2 ? 5 : -5);
    m.armL.rotation.z = 1.2 + flail; m.armR.rotation.z = -1.2 + flail;
    m.legL.rotation.z = 0.7 - flail; m.legR.rotation.z = -0.7 - flail;
    if (this.rng() < 0.5) this.effects.splash(z.x, up + 0.2, z.z, z.heading, Math.PI, 1, 1.5);
  }

  /** A bloater or matron about to go off: it jerks and swells, and a bloater lights up from inside. `k` runs from 0 to 1. */
  private spasm(m: ZombieModel, k: number, z: Zombie): void {
    const t = this.time * 38 + z.id, force = 0.35 + k * 0.65;
    // Fits come in waves until they run together.
    const fit = force * lerp(Math.max(0, Math.sin(this.time * 15)), 1, k), jerk = (speed: number, phase: number) => Math.sin(t * speed + phase) * fit;
    m.torso.rotation.set(-0.15 + jerk(1, 0) * 0.24, jerk(0.7, 2) * 0.3, jerk(1.3, 1) * 0.24);
    m.head.rotation.set(-0.35 + jerk(1.4, 3) * 0.5, jerk(1.1, 1) * 0.4, jerk(0.9, 0) * 0.5);
    m.armL.rotation.set(-0.7 + jerk(1.2, 0) * 0.8, 0, 0.8 + jerk(0.8, 2) * 0.5);
    m.armR.rotation.set(-0.7 + jerk(1.1, 4) * 0.8, 0, -0.8 + jerk(0.9, 5) * 0.5);
    m.root.position.x += jerk(1.7, 0) * 0.035; m.root.position.z += jerk(1.5, 2) * 0.035;
    const swell = 1 + k * k * 0.22 + jerk(0.5, 0) * 0.03, glow = k * (0.55 + 0.45 * Math.sin(k * k * 46));
    m.root.scale.set(swell, 1 + (swell - 1) * 0.3, swell);
    if (z.kind === 'bloater') { m.material.emissive.g += glow * 0.1; m.material.emissive.r += glow * 0.06; }
  }

  private updateCorpses(dt: number): void {
    this.litter.update(dt);
    this.corpses = this.corpses.filter((c) => {
      c.age += dt;
      const lasts = c.hound?.stays ? Infinity : c.crawler ? CRAWLER_CORPSE_SECONDS : CORPSE_SECONDS;
      if (c.age > lasts) { this.discard(c.model); return false; }
      this.lie(c, dt, lasts);
      return true;
    });
  }

  /** Lets a body fall and lie there. It sinks into the street two seconds before `lasts`. */
  private lie(c: Corpse, dt: number, lasts: number): void {
    if (c.fall) {
      c.fall.update(dt, Math.max(0, c.age - lasts + 2) * 0.3, true);
      if (!c.bled && c.age > 0.9) { c.bled = true; const { hips } = c.model.person!.bones, at = hips.getWorldPosition(new THREE.Vector3()); this.effects.pool(at.x, at.z, 0.75 + this.rng() * 0.45); }
      return;
    }
    const { root } = c.model, fall = Math.min(1, c.age * 3.2), slow = Math.exp(-4 * dt);
    if (!c.hound?.stays) { root.position.x += c.vx * dt; root.position.z += c.vz * dt; }
    c.vx *= slow; c.vz *= slow;
    if (!c.hound?.stays) root.rotation.y += c.spin * dt * (1 - fall);
    if (c.hound) {
      c.hound.fall(c.age, this.floor(root.position.x, root.position.z) - Math.max(0, c.age - lasts + 2) * 0.35);
      return;
    }
    root.rotation.order = 'YXZ';
    // Sink into the street before disappearing.
    const sunk = Math.max(0, c.age - lasts + 2) * 0.35 - this.floor(root.position.x, root.position.z);
    if (c.crawler) {
      // Flipped on its back, legs in the air.
      root.rotation.z = fall * Math.PI * 0.86;
      root.position.y = lerp(CRAWLING, 0.6, fall) + Math.sin(fall * Math.PI) * 0.3 - sunk;
      return;
    }
    root.rotation.x = -(fall * fall) * (Math.PI / 2);
    root.position.y = fall * 0.17 - sunk;
  }

  private discard(model: ZombieModel): void {
    this.dynamic.remove(model.root);
    model.material.dispose();
    model.body?.dispose();
    model.person?.dispose();
    model.dog?.dispose();
    model.gator?.dispose();
    model.deer?.dispose();
    model.rat?.dispose();
    model.ghoul?.dispose();
    model.glutton?.dispose();
    model.zoo?.dispose();
  }

  private updatePickups(): void {
    const present = new Set<number>();
    for (const p of this.world.pickups) {
      present.add(p.id);
      let group = this.pickups.get(p.id);
      if (!group) {
        group = this.makePickup(p);
        this.pickups.set(p.id, group);
      }
      group.position.x = p.x; group.position.z = p.z; // Its ramp may have gone over to another floor, or its ice sunk.
      if (!this.attend(group)) continue;
      const spinner = group.children[0];
      spinner.position.y = 0.85 + Math.sin(this.time * 2.4 + p.id) * 0.1;
      spinner.rotation.y = this.time * 1.5 + p.id;
      // Dropped items blink before they vanish.
      group.visible = p.life > 6 || Math.sin(this.time * 14) > -0.3;
    }
    for (const [id, group] of this.pickups) {
      if (present.has(id)) continue;
      this.dynamic.remove(group);
      this.pickups.delete(id);
    }
  }

  private makePickup(p: Pickup): THREE.Group {
    const group = new THREE.Group(), weapon = 'weapon' in p.kind;
    const color = 'weapon' in p.kind ? 0xffb43c : 'throwable' in p.kind ? new THREE.Color(THROWABLES[p.kind.throwable].color).getHex() : { medkit: 0xff5a4e, armor: 0x5aa8ff, ammo: 0xd8e05a }['ammo' in p.kind ? 'ammo' : p.kind.item];
    const model = 'weapon' in p.kind ? makeWeapon(p.kind.weapon).root : 'throwable' in p.kind ? makeThrowable(p.kind.throwable) : 'ammo' in p.kind ? makeAmmo(p.kind.ammo) : makeItem(p.kind.item);
    // Turns about its middle, not its grip, and the longest are shown smaller to stay near the ring.
    let long = 1;
    if (weapon) { const box = new THREE.Box3().setFromObject(model); long = box.max.z - box.min.z; for (const part of model.children) part.position.z -= (box.max.z + box.min.z) / 2; }
    model.scale.setScalar(weapon ? THREE.MathUtils.clamp(1.45 / long, 1.2, 1.7) : 'throwable' in p.kind ? 2.2 : 1);
    if (weapon) model.rotation.z = 0.25;
    const ring = new THREE.Mesh(
      RING,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    ring.position.y = 0.04;
    const halo = new THREE.Mesh(
      DISC, spill(color, 3.2),
    );
    halo.position.y = 0.035;
    halo.rotation.x = ring.rotation.x = -Math.atan(slopeAt(this.world.level, p.x, p.z));
    group.add(model, halo, ring);
    if ('weapon' in p.kind) {
      const label = textPlane(WEAPONS[p.kind.weapon].name, 0.55, '#ffd48a');
      label.position.set(0, 2, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    } else if ('throwable' in p.kind) {
      const { name, color: tone } = THROWABLES[p.kind.throwable], label = textPlane(name, 0.42, tone);
      label.position.set(0, 1.9, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    } else if ('ammo' in p.kind) {
      const label = textPlane(p.kind.ammo === 'all' ? 'All ammo' : WEAPONS[p.kind.ammo].rounds.replace(/^./, (c) => c.toUpperCase()), 0.42, '#e6ec8c');
      label.position.set(0, 1.9, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    } else if (p.kind.item === 'armor') {
      const label = textPlane(ITEMS.armor.name, 0.42, '#a8d0ff');
      label.position.set(0, 1.9, 0);
      label.rotation.x = -rad(CAMERA.pitch);
      group.add(label);
    }
    group.position.set(p.x, this.floor(p.x, p.z), p.z);
    return group;
  }

  /** The main menu looks the player in the face instead of down on them. */
  portrait = false;

  private pullBack(): number { return clamp(1.6 / this.camera.aspect, 1, 1.5); }

  /** Metres the camera stands back more than usual on this street. */
  private back = 0;
  private stepBack(dt: number): number {
    const { player: p, level } = this.world, wide = level.wide?.find((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);
    this.back += ((wide ? wide.distance - CAMERA.distance : 0) - this.back) * (1 - Math.exp(-1.2 * dt));
    return this.back;
  }

  /** The news is on until it breaks off in the opening, and never comes back. */
  private runCity(): void {
    const { opening } = this.world;
    if (opening !== null && opening < OPENING.cut) setNews('broadcast', opening); else setNews('difficulties', opening !== null ? opening - OPENING.cut : this.time);
    updateCity(this.time, this.camera);
  }

  private updateCamera(dt: number): void {
    if (this.portrait) { this.posePortrait(); return; }
    const p = this.world.player, ahead = p.dead ? 0 : CAMERA.lookAhead, ease = 1 - Math.exp(-5 * dt);
    // Leaning toward the marker keeps far throws on the screen.
    const fight = this.world.level.pier ? this.captain : this.world.level.rink ? this.polar : this.world.level.ring ? this.ring : this.world.level.plaza ? this.anchor : this.world.level.den ? this.ratking : this.world.level.station ? this.pumper : this.world.level.roof ? this.attendant : this.world.level.lot ? this.hauler : this.boss, to = fight.focus(p.x + (p.aiming ? p.aiming.x * LEAN : Math.sin(p.heading) * ahead), p.z + (p.aiming ? p.aiming.z * LEAN : Math.cos(p.heading) * ahead));
    this.focus.x += (to.x - this.focus.x) * ease;
    this.focus.z += (to.z - this.focus.z) * ease;
    if (!p.roll?.leap && !p.climb) this.focus.y += (this.base(p.x, p.z) - this.focus.y) * (1 - Math.exp(-9 * dt));
    this.followGround(dt);
    this.shake = Math.max(0, Math.max(this.shake, fight.shake) - dt * 1.6);
    fight.shake = 0;
    const jolt = this.shake ** 1.5 * 1.6;
    const jx = Math.sin(this.time * 71) * jolt, jy = Math.sin(this.time * 93 + 1) * jolt + fight.sink();
    // Narrow windows pull back, so the sides of the street stay in view.
    const dist = this.captain.distance(this.polar.distance(this.ring.distance(this.anchor.distance(this.ratking.distance(this.pumper.distance(this.attendant.distance(this.hauler.distance(lerp(CAMERA.distance, BOSS_VIEW.distance, this.boss.held ** 2 * (3 - 2 * this.boss.held)))))))))) * this.pullBack() + this.stepBack(dt);
    // Into the park the way leads toward the lights on the horizon.
    const park = parkShare(this.world), pitch = rad(lerp(CAMERA.pitch, PARK_PITCH, park));
    this.camera.position.set(this.focus.x + jx, this.focus.y + Math.sin(pitch) * dist + jy, this.focus.z + Math.cos(pitch) * dist);
    this.camera.lookAt(this.focus.x + jx, this.focus.y + 1, this.focus.z);
    if (this.waking !== null) this.rise(this.waking);
    // The towers stand far beyond what can be seen in play.
    const lens = watchNews(this.camera, this.world, CAMERA.fov), far = this.world.opening !== null || park > 0 ? 600 : 120;
    if (lens !== this.camera.fov || far !== this.camera.far) { this.camera.fov = lens; this.camera.far = far; this.camera.updateProjectionMatrix(); }
    this.moon.position.set(this.focus.x - 14, this.focus.y + 30, this.focus.z + 15);
    this.moon.target.position.set(this.focus.x, this.focus.y, this.focus.z);
  }

  private readonly laid = new THREE.Vector3();
  /** Turns the view of the street into that of someone who lies in the grass and gets up. */
  private rise(t: number): void {
    const { player: p } = this.world, away = Math.atan2(p.x - WRECK.x, p.z - WRECK.z), side = away + 0.5, k = THREE.MathUtils.smootherstep(t, WAKES.stirs + 0.9, WAKES.ends), at = this.laid.copy(this.camera.position);
    const breath = Math.sin(t * 1.9) * 0.012, sway = Math.sin(t * 0.83) * 0.02 * (1 - k), drift = Math.min(t, WAKES.stirs + 2) * 0.10, far = 3.5 - drift;
    // Up first and then back, or it would go through the burning edge of the field.
    this.camera.position.set(lerp(p.x + Math.sin(side) * far, at.x, k), lerp(0.98 + breath + drift * 0.3, at.y, k ** 0.8), lerp(p.z + Math.cos(side) * far, at.z, k ** 1.35));
    this.camera.lookAt(lerp(p.x - Math.sin(away) * 2.4, this.focus.x, k), lerp(0.95 + sway, this.focus.y + 1, k), lerp(p.z - Math.cos(away) * 2.4, this.focus.z, k));
    this.camera.rotateZ((0.13 + sway) * (1 - k));
  }

  /** How far the torch is tipped to follow a ramp, metres at the far end of its reach. */
  private lean = 0;
  /** 1 on a floor with another above it, 0 under the sky. */
  private shade = 0;
  private indoors(dx = 0): number { const { player: p, level } = this.world, deck = deckAt(level, p.x + dx, p.z); return deck && !deck.open ? 1 : 0; }

  private followGround(dt: number): void {
    const { player: p, level } = this.world;
    if (level.storeys) this.lean += (this.baseAhead(p.x + Math.sin(p.heading) * 9, p.z + Math.cos(p.heading) * 9) - this.base(p.x, p.z) - this.lean) * (1 - Math.exp(-9 * dt));
    this.shade += (this.indoors() - this.shade) * (this.ramp ? 1 : 1 - Math.exp(-2.5 * dt));
    this.moon.intensity = this.moonlight * (1 - 0.6 * this.shade);
  }

  private posePortrait(): void {
    const p = this.world.player, turn = p.heading + rad(PORTRAIT.side + PORTRAIT.sway * Math.sin(this.time * 0.13)), wide = clamp(this.camera.aspect / 1.78, 0.6, 1.2);
    this.focus.set(p.x, 0, p.z);
    this.camera.position.set(p.x + Math.sin(turn) * PORTRAIT.distance, PORTRAIT.height + 0.06 * Math.sin(this.time * 0.21), p.z + Math.cos(turn) * PORTRAIT.distance);
    // Looks past them, so they stand to the right of the menu.
    this.camera.lookAt(p.x - Math.cos(turn) * PORTRAIT.aside * wide, PORTRAIT.eye, p.z + Math.sin(turn) * PORTRAIT.aside * wide);
    this.moon.position.set(p.x - 14, 30, p.z + 15);
    this.moon.target.position.set(p.x, 0, p.z);
  }

  /** Makes a building see-through while it hides the player or a nearby zombie. */
  private fadeBuildings(dt: number): void {
    const p = this.world.player, slope = 1 / Math.tan(rad(CAMERA.pitch));
    const near = this.world.zombies.filter((z) => Math.hypot(z.x - p.x, z.z - p.z) < 9);
    for (const b of this.buildings) {
      const { def, material, group } = b, reach = def.h * slope;
      const hides = (o: { x: number; z: number }) => o.x > def.x0 - 1 && o.x < def.x1 + 1 && o.z < def.z0 + 0.5 && o.z > def.z0 - reach - 0.5;
      const target = this.portrait ? 1 : hides(p) || near.some(hides) ? 0.16 : 1;
      material.opacity += (target - material.opacity) * (1 - Math.exp(-9 * dt));
      const solid = material.opacity > 0.985;
      if (material.transparent === solid) { material.transparent = !solid; material.depthWrite = solid; material.needsUpdate = true; }
      // Signs and lit windows use shared materials, so they are simply hidden.
      for (const c of group.children) if ((c as THREE.Mesh).material !== material) c.visible = solid;
    }
  }
}

/** The knee folds while its leg swings forward. */
const kneeBend = (stride: number, amount: number) => 0.12 + Math.max(0, -Math.cos(stride)) * 0.85 * amount;

glow.toneMapped = false;
