import { ATTENDANT_SCENE, SWARM, type AttendantAct, type Roof } from '../data/attendant';
import { ANCHOR_SCENE, type AnchorAct, type Plaza, type Weather } from '../data/anchor';
import { ATTACKS, BOSS, ENTRANCE } from '../data/boss';
import { END } from '../data/bridge';
import { HAULER_ATTACKS, HAULER_ENTRANCE, type HaulerAct, type Lot } from '../data/hauler';
import { CHAIN, HEAT, OBJECT_AILMENTS_LAST, PROPS, explosive, nesting, shocking, type ExplosiveId, type Harm, type Nests, type PropDef, type PropId, type Surface } from '../data/props';
import { PLUNGE, PUMPER_SCENE, type PumperAct, type Station } from '../data/pumper';
import { DEN, denHeight, SLAB } from '../data/ratden';
import { CLIMB, CURRENT, FLOOD, LEAP, RAT_SCENE, type Den, type RatAct, type RatForm } from '../data/ratking';
import type { LineId } from '../data/park';
import { floorOf, hasBoss, within, type LevelDef, type Rect } from '../data/level';
import type { HeadAct, HeadId } from '../data/boss';
import type { Carried } from '../data/save';
import { elementalDamage, scaleElemental, type Affinity, type ElementId, type Elemental } from '../data/elements';
import { DROPS, DROP_LIFETIME, ITEMS, STOCK_RANGE, type PickupKind, type PlacedKind } from '../data/pickups';
import { DODGE, PLAYER } from '../data/player';
import { GROUND_TICK, THROW, THROWABLES, THROWABLE_ORDER, type GroundDef, type ThrowableDef, type ThrowableId } from '../data/throwables';
import { SPIN_DOWN, WEAPONS, WEAPON_ORDER, hasRounds, type WeaponDef, type WeaponId } from '../data/weapons';
import { OFFER, type Upgrade } from '../data/upgrades';
import { WAVES, planWave, waveCrowd, waveInterval, waveStrength } from '../data/waves';
import { OPENING, skipTo } from '../data/midtown';
import { creekAt } from '../data/woods';
import { PYTHON, RHINO } from '../data/zoobeasts';
import { BALLOONS, BROOD, CART, CLOWNCAR, COURIER, DIRECTOR, FALL, FOLDED, HUG, SHIELD, KNOCKED_DOWN, PUDDLE, ZOMBIES, type Burst, type Charge, type Gut, type Lurk, type ZombieDef, type ZombieId } from '../data/zombies';
import { buildUp, healthy, inflict, pace, updateAilments, type Ailing } from './ailments';
import { buildColliders, distanceTo, propCollider, rayCircle, rayShape, firstHit, raycast, resolveCircle, type BoxCollider, type CircleCollider, type Collider } from './collision';
import { Attendant, parkRoof, type RoofCar } from './attendant';
import { Anchor, standsOn } from './anchor';
import { Polar, standsOnIce } from './polar';
import { BEAR_SCENE, type BearAct } from '../data/polar';
import { Captain } from './captain';
import type { CaptainAct } from '../data/captain';
import { JUMP, type Pier } from '../data/pier';
import { HOP, type Rink } from '../data/rink';
import { Ringmaster, standsInRing, type CrowdMood } from './ringmaster';
import { BIGTOP, RING_SCENE, type BigTop, type ElephantAct, type RingAct } from '../data/ringmaster';
import { Boss } from './boss';
import { Hauler } from './hauler';
import { BossCards } from './bosscards';
import { chopsWood, isCarny, outfit, runCarny, shootBalloons, updateBalloons, updateFlying, type Balloon, type Flying } from './carnies';
import { Fair } from './fair';
import { Docks, isDocker, runDocker } from './docks';
import { SLIP, onSlick, COURSE } from '../data/docksgear';
import { Voyage, type VoyagePhase } from './voyage';
import { Zoo } from './zoo';
import { high, isBeast, perch, runBeast } from './zoobeasts';
import { angleDelta, clamp, headingOf, makeRng, rad, turnToward, type Rng } from './math';
import { NavGrid } from './navgrid';
import { makeOffer } from './offers';
import { Progression } from './progression';
import { Pumper, standsIn } from './pumper';
import { RatKing } from './ratking';
import { Span } from './span';

/** What the player wants this step, whatever device it came from. */
export interface PlayerInput {
  /** Length 0 to 1. */
  moveX: number; moveZ: number;
  /** Any length; zero keeps the current aim. Moving never turns it. */
  aimX: number; aimZ: number;
  fire: boolean;
  aimAssist: boolean;
  reload: boolean;
  /** -1, 0 or 1. */
  cycleWeapon: number;
  selectWeapon: WeaponId | null;
  /** Held to aim a throwable. While it is, `fire` throws and the guns stay quiet. */
  aimThrow: boolean;
  /** Where a mouse puts the landing marker, from the player. Null lets `aimX` and `aimZ` push it around instead. */
  throwAt: { x: number; z: number } | null;
  cycleThrowable: boolean;
  /** Rolls the way `moveX` and `moveZ` point, or backward when they are zero. */
  dodge: boolean;
}

/** Metres from the player, each way, in which everybody shares a list of what stands there. */
const REACHES = 32;
export const NO_INPUT: Readonly<PlayerInput> = {
  moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, fire: false, aimAssist: false, reload: false, cycleWeapon: 0, selectWeapon: null, aimThrow: false, throwAt: null, cycleThrowable: false, dodge: false,
};

export interface CarriedWeapon { id: WeaponId; mag: number; reserve: number }

export interface Player {
  x: number; z: number; heading: number;
  vx: number; vz: number;
  health: number; armor: number;
  weapons: CarriedWeapon[];
  current: number;
  cooldown: number;
  /** Seconds left, 0 when not reloading. */
  reloading: number;
  reloadTotal: number;
  /** The trigger was pulled during a reload that can be cut short. A trigger held since before it does not count. */
  wantsShot: boolean;
  triggerHeld: boolean;
  /** How fast the barrels of a minigun turn, 0 to 1. It fires at 1. */
  spin: number;
  /** How many of each it carries, and the one picked to throw. */
  throwables: Record<ThrowableId, number>;
  throwable: ThrowableId;
  /** Where the landing marker is, from the player, while one is being aimed. */
  aiming: { x: number; z: number } | null;
  /** Seconds until the next throw. */
  throwWait: number;
  /** The trigger that threw something has to be let go before it fires a gun. */
  throwHeld: boolean;
  invulnerable: number;
  /** The dodge roll going on: its direction, and how far through it is, 0 to 1. */
  roll: { x: number; z: number; done: number; /** The zombies it has bowled over. */ hit: number[]; /** A leap from slab to slab instead, and how many seconds it takes. */ leap?: { x0: number; z0: number; x1: number; z1: number; seconds: number } } | null;
  /** Seconds until the next roll, and seconds left in which an early press still counts. */
  rollWait: number;
  rollAsked: number;
  dead: boolean;
  /** Jumping into a hole: from its edge at `x`, `z` to its middle, and how far through the jump it is, 0 to 1. */
  plunge: { x: number; z: number; mx: number; mz: number; t: number } | null;
  /** Going up the ladder at `x`, `z`, and metres climbed. */
  climb: { x: number; z: number; up: number } | null;
  /** Run down by a bike courier and on the ground, and how far through that it is, 0 to 1. */
  felled: { t: number; heading: number } | null;
  /** In the arms of a mascot, and for how many seconds. */
  hugged: { id: number; t: number } | null;
  /** In the coils of a python: which one, for how many seconds, how far shaken loose, 0 to 1, and the way the stick last pointed. */
  held: { by: number; t: number; shaken: number; way: number | null } | null;
  /** Last Stand works once per run. */
  lastStandUsed: boolean;
  /** Seconds until acid on the ground can hurt again. */
  acid: number;
  ailing: Ailing;
}

/** `thrown` is a crawler still in the air, `leap` a dog springing at the player, `charge` a deer running at them, `surface` an alligator coming up, `down` one knocked off its feet, `climb` one coming over the wall of the roof, `hug` a mascot that holds the player, `crash` a courier flying off his bike, `stunned` one lying beside it, `rides` one on the carousel. */
export type ZombieState = 'idle' | 'chase' | 'kneel' | 'windup' | 'leap' | 'charge' | 'surface' | 'recover' | 'thrown' | 'down' | 'climb' | 'hug' | 'crash' | 'stunned' | 'rides'
  /** Those of the zoo, see zoobeasts.ts. */
  | 'roar' | 'flee' | 'perch' | 'drop' | 'strike' | 'hold' | 'circle' | 'dive' | 'rise';

export interface Zombie {
  id: number; kind: ZombieId;
  x: number; z: number; heading: number;
  health: number;
  /** The health it began with. */
  fullHealth: number;
  state: ZombieState;
  timer: number;
  /** Knockback velocity. */
  kx: number; kz: number;
  /** Per-zombie speed variation, so crowds spread out. */
  pace: number;
  /** Seconds of slowness left. */
  slowed: number;
  /** Hidden under water, where nothing can hurt it. */
  under: boolean;
  /** Seconds until it may attack again, or charge again. */
  wait: number;
  /** The attack it winds up for is a charge. */
  charging: boolean;
  /** How far over a wall it has climbed, 0 to 1, while it does. `x` and `z` are where it will stand. */
  climb?: number;
  /** The belly of a glutton: whether it has split open, and the spot its tentacles go for. */
  gut?: { open: boolean; x: number; z: number };
  /** The nest it came out of. */
  nest?: number;
  /** A courier on his bike. */
  riding?: boolean;
  /** Seconds in which the shield of a riot cop is out of the way. */
  open?: number;
  /** On its way down from a building: seconds since it jumped, how many it takes, and from how high. */
  fall?: { t: number; seconds: number; high: number };
  /** One that cannot be killed has been brought down before. Only the first time earns points. */
  humbled?: boolean;
  /** Broke its legs, and only drags itself along. */
  crawls?: boolean;
  /** What is left of the tank on a vendor's cart, 1 to 0. Gone without his cart. */
  cart?: number;
  // ---- the dead of the amusement park, see carnies.ts
  /** Where the barbell of a strongman is, and where it lies. */
  barbell?: 'held' | 'thrown' | 'lying'; barbellAt?: { x: number; z: number; turn: number };
  /** He is picking it up, and for how long he has not got to it. */
  fetching?: boolean; lost?: number;
  /** Clowns still in the car. */
  clowns?: number;
  /** What the stilts still take, the foot that comes down next, and where. */
  wood?: number; foot?: 'L' | 'R'; stomp?: { x: number; z: number };
  /** How far over he has fallen, 0 to 1, and which way. */
  toppling?: number; falls?: number;
  /** Walks backward, away from the player. */
  backs?: boolean;
  /** Balloons left in the bunch. */
  bunch?: number;
  /** How folded up a contortionist still is, 1 to 0. */
  folded?: number;
  // ---- the animals of the zoo, see zoobeasts.ts
  /** Metres above the ground. */
  height?: number;
  /** The cage it is shut up in, and whether somebody let it out of one, so that it goes for the dead as well. */
  penned?: number; feral?: boolean;
  /** Where it goes, where it comes from, what it circles round and where on that circle it is. */
  spot?: { x: number; z: number }; from?: { x: number; z: number }; home?: { x: number; z: number }; around?: number;
  /** Which way round the player it goes, and seconds until a hyena laughs again. */
  side?: number; laughs?: number;
  /** Whom a rhinoceros has run over already. The player is 0. */
  struck?: number[];
  /** The lion only goes along in the grass, and does not come out this time. */
  shadows?: boolean; shy?: boolean;
  ailing: Ailing;
}

/** What one trigger pull does to the zombies it hits. */
interface Shot { weapon: WeaponId; damage: number; elemental: Elemental; pierce: number; knockback: number; range: number; ignites: boolean; chills: boolean; arcs: boolean; /** Who it has chilled. The pellets of a shotgun count as one. */ chilled: Set<Zombie>; /** What upgrades and crits multiply it by. */ power: number; flames: boolean }

/** Whether anything can touch it. Not in the air, and not under water. */
const reachable = (z: Zombie): boolean => z.health > 0 && z.penned === undefined && z.state !== 'hold' && z.state !== 'kneel' && z.state !== 'thrown' && !z.under && !z.fall && (z.climb ?? 1) >= SWARM.exposed;

/** Whether his shield stops a bullet that flies along `heading`. */
export const shielded = (z: Zombie, heading: number): boolean => z.kind === 'riot' && !(z.open! > 0) && !z.ailing.active.electric && !z.ailing.active.ice && Math.abs(angleDelta(z.heading + Math.PI, heading)) < rad(SHIELD.arc);

/** The cart in front of a hot dog vendor, or null without one. */
export function cartOf(z: Pick<Zombie, 'x' | 'z' | 'heading' | 'cart'>): BoxCollider | null {
  if (z.cart === undefined) return null;
  const sin = Math.sin(z.heading), cos = Math.cos(z.heading);
  return { kind: 'box', x: z.x + sin * CART.ahead, z: z.z + cos * CART.ahead, hx: CART.hx, hz: CART.hz, cos, sin, low: true, surface: 'metal' };
}

/** The middle of each circle a body is made of, the front one first. Most have only one. */
export function parts(z: Pick<Zombie, 'x' | 'z' | 'heading' | 'kind'>): { x: number; z: number }[] {
  const { long = 0 }: ZombieDef = ZOMBIES[z.kind];
  if (!long) return [z];
  const dx = Math.sin(z.heading) * long, dz = Math.cos(z.heading) * long;
  return [{ x: z.x + dx, z: z.z + dz }, { x: z.x, z: z.z }, { x: z.x - dx, z: z.z - dz }];
}
/** The part of a body that is closest to a spot. */
const nearest = (z: Zombie, at: { x: number; z: number }) => parts(z).reduce((a, b) => (Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a));
const rayZombie = (z: Zombie, x: number, y: number, dx: number, dz: number, r: number): number => Math.min(...parts(z).map((o) => rayCircle(x, y, dx, dz, o.x, o.z, r)));

/** Metres south of the player at which something is still on screen. A charge from farther would come out of nowhere. */
const SEEN_SOUTH = 6.5;
/** Metres of water an alligator keeps between its middle and the bank. */
const AFLOAT = 0.6;
/** Seconds from the end of a boss's scene to the cards of a level up. */
const CARDS_WAIT = 0.8;
/** Seconds in which cockroaches pour out of a nest, and how fast they come. */
const HATCH = { seconds: 0.6, speed: 1.6 };
const THORN_KNOCKBACK = 5;
const BOWL_KNOCKBACK = 6;
/** Metres past the middle of a ramp at which the player changes floors. */
const CHANGE = 0.8;
/** Metres a second at which the player pushes bodies away, well above any walking speed. */
const SHOULDER = 14;

/** Something in the street that the elements can harm. */
export interface StreetObject { id: number; prop: PropId; x: number; z: number; shape: BoxCollider | CircleCollider; harm: Harm; /** Ruined at 0. It still stands, but nothing harms it any more. */ health: number; ailing: Ailing; /** Seconds until it explodes, once something has set it off. */ fuse?: number; /** Seconds until a broken power unit strikes again, or a nest sends somebody. */ charge?: number; /** Stands on the bridge of a boss, which breaks it by touching it. */ loose?: true; /** Feeds the water of the round chamber, and mends in so many seconds. */ wired?: true; mends?: number }

/** Whether it is a power unit that has broken open and strikes whoever comes close. */
export const live = (o: StreetObject): boolean => { const s = shocking(o.prop); return !!s && o.health > 0 && o.health <= o.harm.health * s.below; };

export interface Pickup { id: number; kind: PickupKind; x: number; z: number; /** Seconds left. */ life: number }

export interface Puddle { id: number; x: number; z: number; age: number; /** Spat out by the boss of the bridge, so it is larger and spreads over a longer time. */ boss?: true; /** Left behind by the boss of the parking lot: small, and soon gone. */ trail?: true }

/** How a puddle spreads, lasts and hurts. */
export const puddleKind = ({ boss, trail }: Puddle): { radius: number; spread: number; lasts: number; evaporates: number; damage: number } =>
  (trail ? { ...HAULER_ATTACKS.acid, damage: HAULER_ATTACKS.acid.elemental.acid! } : boss ? { ...PUDDLE, ...pick(ATTACKS.acid) } : PUDDLE);
const pick = ({ radius, spread, lasts }: { radius: number; spread: number; lasts: number }) => ({ radius, spread, lasts });

/** A throwable in the air. It flies from 0 to 1 of the way in `flight` seconds. */
export interface Thrown { id: number; kind: ThrowableId; x0: number; z0: number; x1: number; z1: number; age: number; flight: number }

/** Where something thrown is after a share `t` of its flight. The aiming path is drawn with this as well. */
export function thrownAt({ x0, z0, x1, z1 }: Pick<Thrown, 'x0' | 'z0' | 'x1' | 'z1'>, t: number): { x: number; y: number; z: number } {
  const rise = THROW.arc + THROW.arcPerMetre * Math.hypot(x1 - x0, z1 - z0);
  return { x: x0 + (x1 - x0) * t, y: THROW.hand * (1 - t) + 0.08 + 4 * rise * t * (1 - t), z: z0 + (z1 - z0) * t };
}

type GroundId = ThrowableId | ExplosiveId;
const GROUNDS: readonly GroundId[] = [...THROWABLE_ORDER, 'fueldrum', 'gascan'];

/** Ground that burns or is frozen over. */
export interface Patch { id: number; kind: GroundId; x: number; z: number; age: number }

const groundOf = (kind: GroundId): GroundDef | undefined => (kind in THROWABLES ? (THROWABLES[kind as ThrowableId] as ThrowableDef).ground : explosive(kind as ExplosiveId)?.ground);

/** Whether a patch is on fire, rather than frozen. */
export const burns = ({ kind }: Patch): boolean => !!groundOf(kind)?.elemental.fire;

/** Metres of ground a patch covers now, which is exactly as far as it works. */
export function patchRadius({ kind, age }: Patch): number {
  const g = groundOf(kind);
  return g ? g.radius * Math.sqrt(Math.min(1, 0.35 + age * 3) * clamp(1 - (age - g.lasts) / g.fades, 0, 1)) : 0;
}

/** Metres of ground a puddle covers now. It is dangerous exactly as far as this, and 0 once it has evaporated. */
export function puddleRadius(p: Puddle): number {
  const { radius, spread: takes, lasts, evaporates } = puddleKind(p), spread = Math.min(1, p.age / takes), left = clamp(1 - (p.age - lasts) / evaporates, 0, 1);
  return radius * Math.sqrt(spread * left);
}

/** Things that happened during a step. Graphics, sound and rumble react to these. */
export type GameEvent =
  /** The player went over to the other copy of the ramp `from`, `dx` metres east, with all that is on it. See Ramp. */
  | { type: 'floor'; dx: number; from: Rect }
  | { type: 'shot'; weapon: WeaponId; x: number; z: number; heading: number; rays: { heading: number; length: number; /** What stopped the bullet, or null for a zombie or thin air. */ surface: Surface | null; /** The zombie that stopped it. */ stoppedBy: ZombieId | null }[] }
  | { type: 'reload'; weapon: WeaponId }
  /** The magazine is full, or the reserve ran out. Not sent when a reload is cut short. */
  | { type: 'reloaded'; weapon: WeaponId }
  | { type: 'empty' }
  | { type: 'switch'; weapon: WeaponId }
  /** Thrown away because it is empty. */
  | { type: 'discard'; weapon: WeaponId }
  | { type: 'zombieHit'; id: number; kind: ZombieId; x: number; z: number; heading: number; damage: number; /** False for fire and explosions. */ bullet: boolean }
  | { type: 'zombieKneels' | 'zombieRises'; id: number; x: number; z: number; heading: number; /** Points, the first time. */ xp: number }
  | { type: 'zombieDied'; id: number; kind: ZombieId; x: number; z: number; heading: number; push: number; xp: number; /** Metres the ice flies when a frozen body shatters. 0 for any other death. */ shatters: number }
  | { type: 'zombieAlert'; id: number; x: number; z: number }
  | { type: 'zombieSwing'; id: number }
  | { type: 'zombieLeap'; id: number }
  /** A deer broke into its run. */
  | { type: 'zombieCharge'; id: number }
  /** An alligator came up out of the water. */
  | { type: 'surfaced'; id: number; x: number; z: number }
  /** A bloater or matron went off, by itself or because it was killed. */
  | { type: 'burst'; id: number; kind: ZombieId; x: number; z: number; radius: number }
  /** `slow` is the element of slow damage, from a puddle, heat or an ailment, or the bites of a swarm. It is null for a blow or a blast. */
  | { type: 'playerHurt'; damage: number; slow: ElementId | 'bites' | null }
  /** The belly of a glutton begins to split, and its tentacles hit the ground. */
  | { type: 'gutOpens'; id: number; x: number; z: number }
  | { type: 'gutLash'; id: number; x: number; z: number }
  /** Cockroaches pour out of a nest, and there is nothing left of it. */
  | { type: 'nestSpawns'; id: number; x: number; z: number }
  | { type: 'nestDestroyed'; id: number; x: number; z: number; xp: number }
  /** An ailment set in. */
  | { type: 'afflicted'; element: ElementId; who: 'player' | 'zombie' | 'object'; id: number; x: number; z: number }
  | { type: 'ruined'; id: number; x: number; z: number }
  | { type: 'playerDied' }
  | { type: 'pickup'; kind: PickupKind; label: string }
  | { type: 'levelUp'; level: number }
  | { type: 'explosion'; x: number; z: number; radius: number }
  | { type: 'thrown'; kind: ThrowableId }
  /** A throwable landed and went off. */
  | { type: 'blast'; kind: ThrowableId; x: number; z: number; radius: number }
  /** A power unit broke open. From now on it strikes whoever comes close. */
  | { type: 'shorted'; id: number; x: number; z: number }
  /** A bolt jumped from a power unit, or from a zombie when `id` is 0, to a body. The victim is 0 for the player. */
  | { type: 'zapped'; id: number; x: number; z: number; victim: number; tx: number; tz: number }
  /** A barrel or tank in the street went off. It is gone from `objects`. */
  | { type: 'detonated'; id: number; prop: ExplosiveId; x: number; z: number; radius: number }
  | { type: 'dodge'; heading: number }
  /** The player rolled into a zombie and knocked it off its feet. */
  | { type: 'bowled'; id: number; x: number; z: number }
  | { type: 'bulletTime'; seconds: number }
  | { type: 'swapThrowable'; kind: ThrowableId }
  /** The player got to where the boss waits, which is worth saving. `again` is once more as the boss comes, with what was picked up on the way. */
  | { type: 'checkpoint'; again: boolean }
  | { type: 'shove'; x: number; z: number; radius: number }
  | { type: 'burn'; x: number; z: number }
  | { type: 'lastStand' }
  | { type: 'wave'; wave: number }
  | { type: 'waveCleared'; wave: number }
  // ---- the dead of the city center
  /** A courier rings before he rides somebody down. He falls off, skids on ice until he does, or tips over stiff with current. */
  | { type: 'bell'; id: number; x: number; z: number }
  | { type: 'bikeCrash' | 'bikeTips'; id: number; x: number; z: number; heading: number }
  | { type: 'bikeSkid'; id: number; x: number; z: number }
  | { type: 'playerFelled'; heading: number }
  /** A bullet stopped by a riot cop's shield. */
  | { type: 'shieldHit'; id: number; x: number; y: number; z: number; heading: number }
  | { type: 'hugs'; id: number; x: number; z: number }
  | { type: 'jumperFalls'; id: number; x: number; z: number }
  | { type: 'jumperLands'; id: number; x: number; z: number; crawls: boolean }
  | { type: 'cartHit'; id: number; x: number; z: number }
  | { type: 'cartBlows'; id: number; x: number; z: number; radius: number; heading: number }
  // ---- the amusement park, see fair.ts and carnies.ts
  /** The recorded voice, see LINES. */
  | { type: 'parkSays'; line: LineId }
  | { type: 'lampsOn'; row: number; x: number; z: number }
  | { type: 'stepsOff' | 'unfolds' | 'doubleSteps'; id: number; x: number; z: number }
  | { type: 'rideStarts'; ride: 'swing' | 'bumpers' | 'striker'; x: number; z: number }
  | { type: 'floorSparks' | 'startles' | 'galleryOpens' | 'galleryShuts' | 'prize' | 'mirrorLags'; x: number; z: number }
  | { type: 'targetFalls'; i: number; left: number; x: number; z: number }
  /** Bells and lights at a crossing, and somebody did not get off the track. */
  | { type: 'trainComes'; i: number; x: number; z: number } | { type: 'trainHits'; x: number; z: number }
  | { type: 'wheelBreaks' | 'wheelRolls' | 'wheelCrushes' | 'wheelHits' | 'fenceBursts' | 'wheelFalls'; x: number; z: number }
  | { type: 'strongThrows'; id: number; x: number; z: number; heading: number } | { type: 'barbellLands'; id: number; x: number; z: number; heading: number } | { type: 'barbellTaken'; id: number; x: number; z: number }
  | { type: 'strongSlams'; id: number; x: number; z: number; radius: number }
  | { type: 'clownCar'; id: number; beat: 'horn' | 'stops' | 'out' | 'blows'; x: number; z: number }
  | { type: 'stomps'; id: number; x: number; z: number } | { type: 'topples' | 'toppled'; id: number; x: number; z: number; heading: number }
  | { type: 'knivesThrown'; id: number; x: number; z: number; heading: number } | { type: 'knifeSticks'; id: number; x: number; z: number; heading: number; /** In something, and not on the ground. */ wall: boolean }
  | { type: 'balloonGoes' | 'balloonPops'; id: number; x: number; z: number }
  // ---- the docks, see docks.ts and voyage.ts
  | { type: 'loadFalls'; x: number; z: number } | { type: 'loadLands'; x: number; z: number; /** On the gate, which is open now. */ gate: boolean }
  | { type: 'bangs'; x: number; z: number; hard: boolean } | { type: 'doorsBurst'; x: number; z: number }
  | { type: 'climbsOut'; id: number; kind: ZombieId; x: number; z: number } | { type: 'cleaverThrown'; id: number; x: number; z: number }
  | { type: 'voyage'; phase: VoyagePhase; x: number; z: number }
  /** The boat is handed to the far side. */
  | { type: 'landed' }
  | { type: 'crateSlams'; x: number; z: number; hard: number } | { type: 'overboard'; id: number; x: number; z: number } | { type: 'netReady' | 'netSwings'; x: number; z: number }
  | { type: 'orcaComes'; side: 1 | -1; x: number; z: number } | { type: 'orcaBumps' | 'orcaHurt'; x: number; z: number } | { type: 'orcaBeaches'; x: number; z: number; side: 1 | -1 }
  | { type: 'orcaBites'; x: number; z: number; which: number } | { type: 'orcaEats'; id: number; kind: ZombieId; x: number; z: number } | { type: 'orcaSlides'; x: number; z: number; hurt: boolean }
  // ---- the boss of the bridge, see boss.ts
  | { type: 'bossRoar'; why: 'enter' | 'charge' | 'headless'; x: number; z: number }
  /** A front foot came down. `force` runs from 0 to 1. */
  | { type: 'bossStep'; side: 'top' | 'bottom'; x: number; z: number; force: number }
  | { type: 'bossWindup'; head: HeadId; act: HeadAct }
  /** The first moment of a blow, a bite, a throw or a gush of acid, and where it goes. */
  | { type: 'bossHit'; head: HeadId; act: HeadAct; x: number; z: number }
  | { type: 'acidLands'; x: number; z: number; radius: number }
  | { type: 'carFlipped'; id: number; x: number; z: number }
  | { type: 'carBounced'; id: number; x: number; z: number }
  | { type: 'carCrushed'; id: number; x: number; z: number }
  /** Something on the bridge was smashed that does not explode. */
  | { type: 'smashed'; id: number; prop: PropId; x: number; z: number }
  | { type: 'headBurst'; head: HeadId; x: number; z: number; left: number; xp: number }
  /** The last head is gone. The level counts as beaten from here on. */
  | { type: 'bossDied'; x: number; z: number }
  | { type: 'bossFell'; x: number; z: number }
  // ---- the boss of the parking lot, see hauler.ts
  /** The gate slides shut behind the player, and the way out opens in the end. */
  | { type: 'lotShuts' } | { type: 'lotOpens' }
  | { type: 'haulerLeap'; x: number; z: number }
  | { type: 'haulerLands'; x: number; z: number }
  | { type: 'haulerRoar'; why: 'enter' | 'charge' | 'anger'; x: number; z: number }
  | { type: 'haulerStep'; side: 'L' | 'R'; x: number; z: number; force: number }
  | { type: 'haulerWindup'; act: HaulerAct; x: number; z: number }
  /** The first moment of a blow. A charge sends it as it runs the player over, and `reel` is it running into something solid. */
  | { type: 'haulerHit'; act: HaulerAct; x: number; z: number }
  | { type: 'limbTorn'; x: number; z: number }
  | { type: 'limbThrown'; x: number; z: number }
  | { type: 'limbLands'; id: number; x: number; z: number; heading: number; glow: boolean }
  /** It hit the player, and is gone. */
  | { type: 'limbStrikes'; id: number; x: number; z: number; heading: number; glow: boolean }
  | { type: 'burstLaunch'; x: number; z: number }
  /** The level counts as beaten from here on. */
  | { type: 'haulerDied'; x: number; z: number; xp: number }
  | { type: 'haulerFell'; x: number; z: number }
  // ---- the boss of the garage's roof, see attendant.ts
  /** The gate slides shut behind the player, and the stairs down open in the end. */
  | { type: 'roofShuts' } | { type: 'roofOpens' }
  /** What happens in the opening. `grow` comes once for each jerk. */
  | { type: 'attendantScene'; beat: 'bite' | 'shove' | 'skull' | 'knees' | 'grow' | 'whole'; x: number; z: number }
  | { type: 'attendantRoar'; why: 'enter' | 'call' | 'anger'; x: number; z: number }
  | { type: 'attendantStep'; side: 'L' | 'R'; x: number; z: number; force: number }
  | { type: 'attendantWindup'; act: AttendantAct; x: number; z: number }
  /** The first moment of a blow. A roll sends it once more as it runs the player over, and `reel` follows its last bounce. */
  | { type: 'attendantHit'; act: AttendantAct; x: number; z: number }
  | { type: 'attendantLeap'; x: number; z: number }
  | { type: 'attendantLands'; x: number; z: number; radius: number }
  /** Every half turn of the ball, and every time it comes off something. */
  | { type: 'attendantRolls'; x: number; z: number; bounce: boolean }
  | { type: 'carTaken'; id: number; x: number; z: number }
  | { type: 'carThrown'; id: number; x: number; z: number }
  /** `again` is a car that was thrown before, or dropped. It will not be thrown once more. */
  | { type: 'carLands'; id: number; x: number; z: number; again: boolean }
  | { type: 'carFlattened'; id: number; x: number; z: number }
  | { type: 'swarmClimbs'; id: number; x: number; z: number }
  /** The level counts as beaten from here on. */
  | { type: 'attendantDied'; x: number; z: number; xp: number }
  | { type: 'attendantFell'; x: number; z: number }
  | { type: 'attendantTears'; x: number; z: number }
  // ---- the boss of the gas station, see pumper.ts
  | { type: 'stationShuts' }
  /** What happens in the opening. */
  | { type: 'pumperScene'; beat: 'kick' | 'open' | 'nozzle' | 'flare' | 'light' | 'scream'; x: number; z: number }
  | { type: 'pumperRoar'; why: 'enter' | 'anger'; x: number; z: number }
  | { type: 'pumperStep'; side: 'L' | 'R'; x: number; z: number; force: number }
  | { type: 'pumperWindup'; act: PumperAct; x: number; z: number }
  /** He swallows fuel: gulp `n` of `of`. `pumperHeals` once he has had all of it. */
  | { type: 'pumperGulp'; n: number; of: number; x: number; z: number }
  | { type: 'pumperHeals'; x: number; z: number }
  /** Fire that does harm starts at the nozzle. For `shot` it is a dart at a gas can. */
  | { type: 'pumperFire'; act: PumperAct; seconds: number; x: number; z: number }
  /** A gas can leaves his hand, and lands. When it goes off, that is `detonated`. */
  | { type: 'pumperToss'; x: number; z: number }
  | { type: 'canLands'; x: number; z: number }
  /** The level counts as beaten from here on. */
  | { type: 'pumperDied'; x: number; z: number; xp: number }
  /** What happens as he dies. `pull` comes three times, the last one with `snap`, and `falls` twice: to his knees and over. */
  | { type: 'pumperBeat'; beat: 'pull' | 'snap' | 'lit' | 'pump' | 'burns' | 'falls' | 'out'; x: number; z: number }
  | { type: 'playerJumps'; x: number; z: number }
  // ---- the boss of the city center, see anchor.ts
  /** The way into the plaza shuts, and its back gate has opened. */
  | { type: 'plazaShuts' } | { type: 'plazaOpens' }
  | { type: 'anchorScene'; beat: 'stops' | 'looks' | 'stands' | 'leaps' | 'glass' | 'lands' | 'cables' | 'jaw' | 'scream' | 'whole'; x: number; z: number }
  | { type: 'anchorStep'; side: 'L' | 'R'; x: number; z: number; force: number }
  /** He begins something, and its windup is over. */
  | { type: 'anchorWindup'; act: AnchorAct; x: number; z: number }
  | { type: 'anchorHits'; act: AnchorAct; x: number; z: number }
  /** His microphone, or he himself, comes down on the ground. */
  | { type: 'anchorSlams'; act: AnchorAct; radius: number; x: number; z: number }
  | { type: 'deskLands'; x: number; z: number } | { type: 'deskBreaks'; x: number; z: number }
  | { type: 'vanHits'; x: number; z: number } | { type: 'vanStops'; x: number; z: number }
  /** The weather report shows its squares, and they are hit. `round` 1 is the second strike of lightning. */
  | { type: 'weatherWarns'; kind: Weather; round: number; x: number; z: number }
  | { type: 'weatherHits'; kind: Weather; spots: { x: number; z: number }[]; x: number; z: number }
  | { type: 'gearBreaks'; gear: 'camera' | 'light' | 'tower'; i: number; x: number; z: number }
  | { type: 'cameraOn'; x: number; z: number }
  | { type: 'towerLands'; i: number; /** It came down on him. */ hit: boolean; way: number; x: number; z: number }
  /** A commercial break. `cut` if the player shot out all the lights. */
  | { type: 'adStarts'; x: number; z: number } | { type: 'adEnds'; cut: boolean; x: number; z: number }
  | { type: 'lightsOut'; x: number; z: number }
  | { type: 'wireShocks'; who: 'player' | 'boss'; x: number; z: number }
  | { type: 'anchorDied'; x: number; z: number; xp: number }
  /** Moments of his death, see ANCHOR_DEATH. */
  | { type: 'anchorBeat'; beat: 'stands' | 'tie' | 'speaks' | 'bursts' | 'card' | 'falls' | 'down' | 'gate'; x: number; z: number }
  // ---- the boss of the shipping docks, see captain.ts
  | { type: 'captainScene'; beat: 'rams' | 'thrown' | 'lands' | 'lunges' | 'anchor' | 'still' | 'tight' | 'hand' | 'stands' | 'frees' | 'shuts' | 'roars' | 'free'; x: number; z: number }
  | { type: 'captainWindup'; act: CaptainAct; x: number; z: number } | { type: 'captainHit'; act: CaptainAct; x: number; z: number }
  | { type: 'captainStep'; side: 'L' | 'R'; force: number; x: number; z: number }
  | { type: 'flukeSlams'; radius: number; x: number; z: number } | { type: 'chainHooks'; what: 'player' | 'crate'; x: number; z: number }
  /** A container is pulled off its stack, thrown, comes down, or goes into the river. */
  | { type: 'crateFalls' | 'crateFlies' | 'crateSinks'; i: number; x: number; z: number } | { type: 'crateLands'; i: number; thrown: boolean; radius: number; x: number; z: number }
  | { type: 'boatLies'; x: number; z: number } | { type: 'fuelBurns'; x: number; z: number }
  | { type: 'captainCrashes'; what: 'boat' | 'crate'; x: number; z: number } | { type: 'captainStunned'; seconds: number; x: number; z: number }
  | { type: 'captainDives'; x: number; z: number } | { type: 'captainLeaps'; x: number; z: number } | { type: 'captainLands'; radius: number; x: number; z: number }
  /** The deck comes apart, one of its pieces is about to go, and goes. */
  | { type: 'deckBreaks'; x: number; z: number } | { type: 'deckCreaks' | 'deckTears'; piece: number; x: number; z: number }
  | { type: 'deckShakes'; seconds: number; x: number; z: number } | { type: 'anchorPunches'; radius: number; x: number; z: number }
  | { type: 'hornBlows'; /** The one that puts out the lights. */ first: boolean; x: number; z: number } | { type: 'netsTear'; x: number; z: number }
  | { type: 'shellBreaks'; i: number; x: number; z: number }
  | { type: 'captainDied'; x: number; z: number; xp: number }
  /** Moments of his death, see CAPTAIN_DEATH. */
  | { type: 'captainBeat'; beat: 'tips' | 'slides' | 'holds' | 'first' | 'second' | 'third' | 'takes' | 'quiet' | 'groans' | 'falls' | 'lands'; x: number; z: number }
  | { type: 'pierOpens'; x: number; z: number }
  // ---- the boss of the zoo, see polar.ts
  /** The way onto the ice shuts. */
  | { type: 'rinkShuts' }
  | { type: 'bearScene'; beat: 'stalks' | 'roars' | 'leaps' | 'paw' | 'slams' | 'bites' | 'under' | 'quiet' | 'cracks' | 'free' | 'bursts'; x: number; z: number }
  | { type: 'bearWindup'; act: BearAct; x: number; z: number } | { type: 'bearHit'; act: BearAct; x: number; z: number }
  | { type: 'bearStep'; foot: number; force: number; x: number; z: number }
  | { type: 'bearRoar'; why: 'enter' | 'rage' | 'die'; x: number; z: number }
  /** He goes under, the ice rises over him, and he comes up through it. */
  | { type: 'bearDives'; x: number; z: number } | { type: 'iceBulges'; seconds: number; x: number; z: number } | { type: 'bearBursts'; radius: number; x: number; z: number }
  | { type: 'bearLands'; radius: number; x: number; z: number } | { type: 'iceRing'; x: number; z: number }
  /** What his slide ends in. */
  | { type: 'bearCrashes'; what: 'wall' | 'trestle' | 'berg'; x: number; z: number } | { type: 'bearStunned'; seconds: number; x: number; z: number }
  | { type: 'lionLands'; radius: number; x: number; z: number }
  | { type: 'bergBreaks'; i: number; x: number; z: number } | { type: 'trestleCracks'; i: number; x: number; z: number }
  | { type: 'plateBreaks'; i: number; /** By fire. */ melted: boolean; x: number; z: number }
  | { type: 'floeCracks'; slab: number; x: number; z: number } | { type: 'floeBreaks'; slab: number; x: number; z: number }
  /** Moments of the train coming down, see BEAR_CRASH. `caught` if he lies in its way. */
  | { type: 'crashBeat'; beat: 'gives' | 'whistle' | 'sags' | 'comes' | 'meets' | 'cracks' | 'breaks'; caught: boolean; x: number; z: number }
  | { type: 'bearDied'; x: number; z: number; xp: number }
  /** Moments of his death, see BEAR_DEATH. */
  | { type: 'bearBeat'; beat: 'rears' | 'falls' | 'still' | 'bursts' | 'takes'; x: number; z: number }
  // ---- the boss of the amusement park, see ringmaster.ts
  /** The way into the ring shuts. */
  | { type: 'ringShuts' }
  | { type: 'ringScene'; beat: 'spot' | 'turns' | 'bows' | 'hat' | 'whispers' | 'speaks' | 'lights' | 'whole'; x: number; z: number }
  | { type: 'ringStep'; side: 'L' | 'R'; limps: boolean; x: number; z: number; force: number }
  /** He begins something, and its windup is over. */
  | { type: 'ringWindup'; act: RingAct; x: number; z: number } | { type: 'ringHits'; act: RingAct; x: number; z: number }
  /** The tip of his whip is here. */
  | { type: 'whipCracks'; x: number; z: number }
  /** The player rolled through a hoop, it comes back off the curb, or falls over and goes out. */
  | { type: 'hoopJumped'; x: number; z: number } | { type: 'hoopBounces'; x: number; z: number } | { type: 'hoopOut'; x: number; z: number }
  | { type: 'hatCaught'; x: number; z: number }
  | { type: 'cannonFires'; x: number; z: number } | { type: 'cannonBackfires'; x: number; z: number }
  /** He comes down out of the air. */
  | { type: 'ringLands'; radius: number; x: number; z: number }
  | { type: 'boxesSwap'; x: number; z: number } | { type: 'boxFound'; x: number; z: number } | { type: 'boxOpens'; x: number; z: number } | { type: 'boxBursts'; i: number; x: number; z: number }
  | { type: 'rocketFlies'; x: number; z: number } | { type: 'rocketBursts'; x: number; z: number }
  | { type: 'elephantComes'; x: number; z: number } | { type: 'elephantFalls'; x: number; z: number } | { type: 'elephantDown'; x: number; z: number }
  | { type: 'elephantWindup'; act: ElephantAct; x: number; z: number } | { type: 'elephantHits'; act: ElephantAct; x: number; z: number }
  | { type: 'elephantStep'; foot: number; x: number; z: number; force: number }
  /** The main pole takes a blow, one of the others goes over, and its canvas is down. */
  | { type: 'poleCracks'; x: number; z: number } | { type: 'poleFalls'; i: number; way: number; x: number; z: number } | { type: 'canvasLands'; i: number; x: number; z: number }
  | { type: 'crowd'; mood: CrowdMood; x: number; z: number }
  | { type: 'ringDied'; x: number; z: number; xp: number }
  /** Moments of his death, see RING_DEATH. */
  | { type: 'ringBeat'; beat: 'limps' | 'stands' | 'hat' | 'hush'; x: number; z: number }
  // ---- the zoo, see zoo.ts and zoobeasts.ts
  | { type: 'lionRoars' | 'lionGrowls' | 'lionFlees'; id: number; x: number; z: number }
  /** He goes along in the grass, unseen but for how it moves. */
  | { type: 'lionStalks'; x: number; z: number }
  /** Through the bars at the back of his den. */
  | { type: 'denBursts'; x: number; z: number }
  | { type: 'penOpens'; pen: number; x: number; z: number }
  | { type: 'fenceZaps' | 'fenceDies' | 'fenceHums' | 'surge'; x: number; z: number }
  | { type: 'crossingRings'; i: number; x: number; z: number }
  | { type: 'trainWhistles'; x: number; z: number }
  | { type: 'wallBreaks'; wall: number; x: number; z: number }
  /** An animal bites one of the dead. */
  | { type: 'mauls'; id: number; x: number; z: number }
  | { type: 'laughs' | 'chimpThrows' | 'chimpDrops' | 'chimpLands' | 'rhinoSnorts' | 'rhinoCrash' | 'hisses' | 'penguinSlides' | 'vultureDives'; id: number; x: number; z: number }
  /** It is about to dive at a spot. */
  | { type: 'vultureScreams'; id: number; x: number; z: number; tx: number; tz: number }
  /** A python has the player, and then no longer. */
  | { type: 'coils' | 'shakenOff'; id: number; x: number; z: number }
  // ---- the boss of the sewers, see ratking.ts
  | { type: 'denShuts' }
  /** What happens in the opening, see RAT_SCENE. */
  | { type: 'ratScene'; beat: 'first' | 'few' | 'flood' | 'pile' | 'knot' | 'rears' | 'scream' | 'whole'; x: number; z: number }
  | { type: 'ratRoar'; why: 'enter' | 'split' | 'knot' | 'die'; x: number; z: number }
  | { type: 'ratWindup'; act: RatAct; form: RatForm; x: number; z: number }
  /** The first moment of a blow. */
  | { type: 'ratHit'; act: RatAct; form: RatForm; x: number; z: number }
  /** A roll ends at the wall. */
  | { type: 'ratWall'; form: RatForm; x: number; z: number }
  | { type: 'ratStunned'; x: number; z: number; seconds: number }
  /** Filth runs out of the pipe it is about to come out of, and out it comes. */
  | { type: 'ratDrips'; x: number; z: number; seconds: number }
  | { type: 'ratBursts'; x: number; z: number }
  /** A piece of the ceiling comes down under where it crawls. */
  | { type: 'ratRubble'; x: number; z: number }
  | { type: 'ratLands'; x: number; z: number; radius: number }
  /** It threw rats, and one of them bursts. */
  | { type: 'ratTossed'; x: number; z: number }
  | { type: 'ratSplat'; x: number; z: number; radius: number }
  | { type: 'ratTail'; beat: 'out' | 'holds' | 'cut' | 'bite'; x: number; z: number }
  /** The grate is torn out, the water rises or falls to `to`, and the three grow together. */
  | { type: 'ratTears'; x: number; z: number }
  | { type: 'floodRises' | 'floodFalls'; to: number; x: number; z: number }
  | { type: 'ratJoins'; x: number; z: number }
  /** It dives or comes up. */
  | { type: 'ratSplashes'; x: number; z: number; force: number }
  /** It comes down on a slab, which holds if it is the last one. */
  | { type: 'slabBreaks'; slab: number; whole: boolean; x: number; z: number }
  /** One of its tails beats down. */
  | { type: 'ratSlams'; x: number; z: number; radius: number }
  /** Current runs through all of the water, from this spot. */
  | { type: 'currentRuns'; x: number; z: number }
  /** The level counts as beaten from here on. */
  | { type: 'ratDied'; x: number; z: number; xp: number }
  | { type: 'ratBeat'; beat: 'spins' | 'pulls' | 'drains' | 'sinks' | 'gone'; x: number; z: number }
  | { type: 'ladderDrops' | 'ladderDown'; x: number; z: number }
  | { type: 'playerLeaps'; x: number; z: number; x1: number; z1: number }
  | { type: 'playerClimbs'; x: number; z: number };

/** Where the endless mode stands. */
export interface WaveState {
  /** The wave going on, or the last one. 0 before the first. */
  number: number;
  /** Who has still to come. */
  coming: { kind: ZombieId; count: number }[];
  /** Seconds until the next wave, 0 while one is going on. */
  rest: number;
  /** Seconds since a zombie last came or died. */
  quiet: number;
  /** The last wave that brought a gun of the kind that is thrown away when empty. */
  special?: number;
}

export class World {
  readonly player: Player;
  readonly progression = new Progression();
  readonly colliders: Collider[];
  readonly nav: NavGrid;
  zombies: Zombie[] = [];
  pickups: Pickup[] = [];
  /** Boxes of ammo it is not settled yet which gun they are for, see stock(). */
  stashes: { x: number; z: number; all: boolean }[] = [];
  puddles: Puddle[] = [];
  thrown: Thrown[] = [];
  patches: Patch[] = [];
  /** Knives and barbells in the air, and balloons that drift about. */
  flying: Flying[] = [];
  balloons: Balloon[] = [];
  /** The rides of the amusement park. */
  readonly fair: Fair | null = null;
  /** The gear of the zoo. */
  readonly zoo: Zoo | null = null;
  /** The gear of the docks, and the boat. */
  readonly docks: Docks | null = null;
  readonly voyage: Voyage | null = null;
  private groundTimer = 0;
  /** Buildings and the edge of town. Anything else can be thrown over. */
  private readonly walls: Collider[];
  /** What a blast cannot reach round. Barrels and nests do not count, or one would shield the next. */
  private readonly cover: Collider[];
  readonly objects: StreetObject[] = [];
  events: GameEvent[] = [];
  /** The cards on offer while the player chooses. Null inside it is a supply drop. */
  offer: (Upgrade | null)[] | null = null;
  private declined = new Set<string>();
  time = 0;
  /** Seconds left in which every zombie is slow. */
  bulletTime = 0;
  kills = 0;
  /** The level is won, by its `goal`. Whatever decides that calls `beatLevel`, and the game saves. */
  beaten = false;
  /** Seconds that count for the records: all but what is only watched, and nothing once the level is won. */
  runTime = 0;
  /** The same for the fight with the boss alone. */
  fightTime = 0;
  /** Null in a level that can be beaten. */
  readonly wave: WaveState | null = null;
  /** What a zombie's health, damage and speed are multiplied by. */
  private strength = { health: 1, damage: 1, speed: 1 };
  private nextId = 1;
  /** The bridge of a level that ends with a boss, and the boss once it has come. */
  readonly span: Span | null = null;
  boss: Boss | null = null;
  /** The boss of a parking lot, once it has come. */
  hauler: Hauler | null = null;
  /** The boss of the garage's roof, once the player is up there with him, and the cars he throws. */
  attendant: Attendant | null = null;
  roofCars: RoofCar[] = [];
  /** The boss of the gas station, once he is about to come out of its store. */
  pumper: Pumper | null = null;
  /** The boss of the sewers, once the first rat is about to come. */
  ratking: RatKing | null = null;
  /** The boss of the city center, once he is about to look up from his desk. */
  anchor: Anchor | null = null;
  /** The boss of the amusement park, once the way into the ring has shut. */
  ringmaster: Ringmaster | null = null;
  /** The boss of the zoo, once the way onto the ice has shut. */
  bear: Polar | null = null;
  /** The boss of the docks, once the boat has got to his pier. */
  captain: Captain | null = null;
  /** The stairs down are open. */
  private stairs = false;
  /** The gates of the lot it is fought in, as far as they are shut. */
  readonly gates: { way: BoxCollider | null; exit: BoxCollider | null } = { way: null, exit: null };
  /** Seconds since the gate shut behind the player, or -1. */
  private sealed = -1;
  readonly bossCards = new BossCards(this);
  /** Where the damage being done comes from, for the cards. */
  private source: 'throwable' | null = null;
  /** While something that blew up, or the fire it left, is doing the damage. */
  private blasting = false;
  private spawnTimer = 0;
  /** Seconds the chainsaw stays stuck in something large. */
  private sawing = 0;
  /** When something last came up out of the water. */
  private surfacedAt = -Infinity;
  readonly rng: Rng;
  /** Placed zombies the player has not come near yet. */
  private asleep: LevelDef['zombies'] = [];
  /** Metres from the edge of the water, below zero on dry land. */
  wet = (x: number, z: number): number => creekAt(this.level.woods, x, z);
  private readonly wayOut: ((x: number, z: number) => number) | null = null;

  /** Whether the player has got to where the boss waits. */
  reachedBoss = false;
  /** Seconds since the opening began, see OPENING. Null once it is over, or where there is none. Nothing else moves meanwhile. */
  opening: number | null = null;
  /** Those still up on their buildings. */
  private aloft: NonNullable<LevelDef['jumpers']> = [];
  /** Those still folded up in their boxes. */
  private boxed: NonNullable<LevelDef['boxed']> = [];

  /** `carried` is what the player brings from the level before. `atBoss` starts right before the boss instead of at the beginning. */
  constructor(readonly level: LevelDef, seed = 1, carried: Carried | null = null, atBoss = false) {
    this.rng = makeRng(seed);
    this.colliders = buildColliders(level);
    this.walls = buildColliders({ ...level, props: [] });
    this.cover = buildColliders({ ...level, props: level.props.filter((o) => !explosive(o.prop) && !nesting(o.prop)) });
    if (level.lot) this.gates.exit = this.shut(level.lot.exit);
    if (level.roof) { this.roofCars = parkRoof(this, level.roof); for (const c of this.roofCars) this.colliders.push(c.shape); }
    if (level.station) standsIn(this, level.station);
    if (level.plaza) { standsOn(this, level.plaza); this.gates.exit = this.shutAcross(level.plaza.exit); }
    if (level.ring) standsInRing(this, level.ring);
    if (level.rink) standsOnIce(this, level.rink);
    if (level.fair) this.fair = new Fair(this, level, atBoss);
    if (level.zoo) this.zoo = new Zoo(this, level, atBoss);
    if (level.docks) { this.docks = new Docks(this, atBoss); this.voyage = new Voyage(this, atBoss); }
    // Whoever never gets up is something to walk round, dead or alive. Bullets go over it and hit the body.
    for (const o of level.zombies) if ((ZOMBIES[o.zombie] as ZombieDef).gut) this.colliders.push({ kind: 'circle', x: o.x, z: o.z, r: ZOMBIES[o.zombie].radius, low: true, surface: 'flesh' });
    this.nav = new NavGrid(level.bounds, this.colliders, undefined, level.storeys?.ramps);
    this.zoo?.bar();
    this.player = {
      x: level.start.x, z: level.start.z, heading: rad(level.start.facing), vx: 0, vz: 0,
      health: this.progression.stats.maxHealth, armor: 0,
      weapons: [], current: 0, cooldown: 0, reloading: 0, reloadTotal: 1, wantsShot: false, triggerHeld: false, spin: 0,
      throwables: { frag: 0, molotov: 0, ice: 0 }, throwable: 'frag', aiming: null, throwWait: 0, throwHeld: false, invulnerable: 0, roll: null, rollWait: 0, rollAsked: 0, dead: false, plunge: null, climb: null, felled: null, hugged: null, held: null, lastStandUsed: false, acid: 0, ailing: healthy(),
    };
    for (const o of level.props) {
      const { harm }: PropDef = PROPS[o.prop];
      if (harm) this.objects.push({ id: this.nextId++, prop: o.prop, x: o.x, z: o.z, shape: ((explosive(o.prop) || nesting(o.prop)) && this.colliders.find((c): c is BoxCollider | CircleCollider => c.kind !== 'woods' && c.x === o.x && c.z === o.z)) || propCollider(o), harm, health: harm.health, ailing: healthy() });
    }
    if (level.den) for (const o of this.objects) if (shocking(o.prop) && Math.hypot(o.x - level.den.x, o.z - level.den.z) < DEN.radius) o.wired = true;
    if (carried) this.unpack(carried);
    else this.giveWeapon(PLAYER.startingWeapon);
    if ('waves' in level.goal) this.wave = { number: 0, coming: [], rest: WAVES.first, quiet: 0 };
    for (const t of level.throwables) this.addPickup({ throwable: t.throwable }, t.x, t.z);
    for (const i of level.items) this.addPickup({ item: i.item }, i.x, i.z);
    // Last, because what lies in place of an owned gun depends on the supplies around it. The waves bring out the guns one by one.
    if (!this.wave) for (const w of level.weapons) this.addPickup({ weapon: w.weapon }, w.x, w.z);
    for (const c of level.caches ?? []) this.addPickup(this.supplies(c.x, c.z), c.x, c.z);
    this.asleep = level.zombies;
    if (level.opening && !atBoss) this.opening = 0;
    this.aloft = atBoss ? [] : level.jumpers ?? [];
    this.boxed = atBoss ? [] : level.boxed ?? [];
    if (atBoss && hasBoss(level)) {
      if (level.boss) { this.player.x = level.boss.x + ENTRANCE.start; this.player.z = level.boss.z; this.player.heading = Math.PI / 2; }
      if (level.lot) { this.player.x = level.lot.start.x; this.player.z = level.lot.start.z; this.player.heading = -Math.PI / 2; }
      if (level.roof) { this.player.x = level.roof.start.x; this.player.z = level.roof.start.z; this.player.heading = Math.PI / 2; }
      if (level.station) { this.player.x = level.station.start.x; this.player.z = level.station.start.z; this.player.heading = Math.PI / 2; }
      if (level.den) { this.player.x = level.den.start.x; this.player.z = level.den.start.z; this.player.heading = Math.PI / 2; }
      if (level.ring) { this.player.x = level.ring.start.x; this.player.z = level.ring.start.z; this.player.heading = Math.PI; }
      if (level.rink) { this.player.x = level.rink.start.x; this.player.z = level.rink.start.z; this.player.heading = Math.PI / 2; }
      if (level.pier) { this.player.x = level.pier.x - 20; this.player.z = level.pier.z - 13.5; this.player.heading = Math.PI / 2; }
      if (level.plaza) { this.player.x = level.plaza.start.x; this.player.z = level.plaza.start.z; this.player.heading = Math.PI; }
      this.reachedBoss = true;
      this.asleep = [];
    }
    this.rouse();
    this.stock();
    if (level.boss) this.span = new Span(this, level.boss.x, level.boss.z);
    if ('reach' in level.goal) { const r = level.plaza?.lot ?? level.goal.reach; /* The park lies behind a gate that is still shut. */ this.wayOut = level.docks ? this.nav.distancesTo(COURSE.moored + 1, COURSE.z) : this.nav.distancesTo((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); }
    this.docks?.bar();
  }

  /** Metres from the player. From a ramp both of its floors can be seen. */
  private seenFrom(): (o: { x: number; z: number }) => number {
    const p = this.player, beyond = this.level.storeys?.ramps.find((r) => within(r, p.x, p.z))?.copy ?? 0;
    return (o) => Math.min(Math.hypot(o.x - p.x, o.z - p.z), Math.hypot(o.x - p.x - beyond, o.z - p.z));
  }

  /** Brings out the placed zombies near the player, and puts away those left standing far behind. */
  private rouse(): void {
    const { wake = Infinity } = this.level, away = this.seenFrom();
    const near = this.asleep.filter((o) => away(o) <= wake);
    if (near.length) {
      this.asleep = this.asleep.filter((o) => away(o) > wake);
      for (const o of near) { const z = this.addZombie(o.zombie, o.x, o.z, 'idle'); if (o.facing !== undefined) z.heading = rad(o.facing); }
    }
    const left = this.zombies.filter((o) => o.state === 'idle' && o.penned === undefined && away(o) > wake * 1.6);
    if (!left.length) return;
    this.zombies = this.zombies.filter((o) => !left.includes(o));
    this.asleep = [...this.asleep, ...left.map((o) => ({ zombie: o.kind, x: o.x, z: o.z, ...((ZOMBIES[o.kind] as ZombieDef).gut && { facing: (o.heading * 180) / Math.PI }) }))];
  }

  /** Metres left to walk to the place that beats the level, or null when it is beaten some other way. */
  get toGoal(): number | null {
    if (this.pumper && this.level.station) return this.pumper.alive ? 0 : Math.max(0, Pumper.rim(this.level.station, this.player));
    if (this.ratking) return this.ratking.open ? Math.hypot(this.player.x - this.ratking.den.x - DEN.ladder.x, this.player.z - this.ratking.den.z - DEN.ladder.z) : 0;
    if (this.captain) return this.captain.toShore;
    if (this.ringmaster || this.bear) return 0;
    if (this.anchor) { const { leave: r } = this.anchor.plaza, p = this.player; return this.anchor.alive ? 0 : Math.hypot(Math.max(0, p.x - r.x1, r.x0 - p.x), Math.max(0, p.z - r.z1, r.z0 - p.z)); }
    const { span, hauler, attendant, player: p } = this, leave = hauler && !hauler.alive ? hauler.lot.leave : attendant && !attendant.alive ? attendant.roof.leave : null;
    if (leave) { return Math.hypot(Math.max(0, p.x - leave.x1, leave.x0 - p.x), Math.max(0, p.z - leave.z1, leave.z0 - p.z)); }
    if (span?.end != null) return Math.max(0, span.end + END.leave - p.x);
    if (span && p.x > span.x) return 0;
    return this.wayOut && this.wayOut(p.x, p.z);
  }
  /** On the bridge of a boss, where no zombie follows. */
  get onSpan(): boolean { return !!this.span && this.player.x > this.span.x; }

  /** Shut in with a boss, or about to be. No other zombie comes any more. */
  get cornered(): boolean { return this.onSpan || this.sealed >= 0 || !!this.voyage?.away; }
  /** What runs by itself in this level, and can be shot. */
  private get gear(): Fair | Zoo | Docks | null { return this.fair ?? this.zoo ?? this.docks; }
  /** Whichever boss there is. */
  get foe(): { phase: string; deadFor: number; health: number } | null {
    const { boss, hauler, attendant, pumper, ratking, anchor, ringmaster, bear, captain } = this;
    if (captain) return { phase: captain.phase, deadFor: captain.deadFor, health: captain.zombie.fullHealth };
    if (bear) return { phase: bear.phase, deadFor: bear.deadFor, health: bear.zombie.fullHealth };
    if (ringmaster) return { phase: ringmaster.phase, deadFor: ringmaster.deadFor, health: ringmaster.whole };
    if (anchor) return { phase: anchor.phase, deadFor: anchor.deadFor, health: anchor.zombie.fullHealth };
    if (ratking) return { phase: ratking.phase, deadFor: ratking.deadFor, health: ratking.main.zombie.fullHealth };
    if (pumper) return { phase: pumper.phase, deadFor: pumper.deadFor, health: pumper.zombie.fullHealth };
    if (attendant) return { phase: attendant.phase, deadFor: attendant.deadFor, health: attendant.zombie.fullHealth };
    return boss ? { phase: boss.phase, deadFor: boss.deadFor, health: boss.heads.reduce((sum, h) => sum + h.zombie.fullHealth, 0) } : hauler && { phase: hauler.phase, deadFor: hauler.deadFor, health: hauler.zombie.fullHealth };
  }

  private shut({ x, z0, z1 }: Lot['way']): BoxCollider {
    const gate: BoxCollider = { kind: 'box', x, z: (z0 + z1) / 2, hx: 0.12, hz: (z1 - z0) / 2, cos: 1, sin: 0, low: true, surface: 'metal' };
    this.colliders.push(gate);
    return gate;
  }

  /** The same from side to side. */
  private shutAcross({ z, x0, x1 }: Plaza['way']): BoxCollider { return this.setCollider({ kind: 'box', x: (x0 + x1) / 2, z, hx: (x1 - x0) / 2, hz: 0.12, cos: 1, sin: 0, low: true, surface: 'metal' }); }
  setCollider(c: BoxCollider): BoxCollider;
  setCollider(c: CircleCollider): CircleCollider;
  setCollider(c: BoxCollider | CircleCollider): BoxCollider | CircleCollider { this.colliders.push(c); return c; }
  dropCollider(c: Collider): void { const at = this.colliders.indexOf(c); if (at >= 0) this.colliders.splice(at, 1); }
  /** Whatever is set down in exactly this place. */
  removePost({ x, z }: { x: number; z: number }): void { for (const c of this.colliders.filter((o) => o.x === x && o.z === z)) this.dropCollider(c); }
  removeZombie(z: Zombie): void { this.zombies = this.zombies.filter((o) => o !== z); }
  /** Something of his own that hurts a boss. */
  harmBoss(z: Zombie, damage: number, elemental: Elemental): void { this.damageZombie(z, damage, z.heading, 0, null, elemental); }

  /** The plaza of the network: its way in shuts behind the player, and the anchor looks up from his desk. */
  private runPlaza(at: Plaza, dt: number): void {
    const { player: p } = this, { lot, exit } = at;
    if (this.sealed < 0) {
      if (p.dead || !within(lot, p.x, p.z) || p.z > at.way.z - 1.9) return;
      this.sealed = 0;
      this.gates.way = this.shutAcross(at.way);
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'plazaShuts' });
      return;
    }
    if (!this.anchor) {
      // Those who got in as well are dealt with first. The others stay behind the gate.
      if (!this.zombies.some((z) => within(lot, z.x, z.z))) this.sealed += dt;
      if (!p.dead && this.sealed > ANCHOR_SCENE.waits) {
        this.anchor = new Anchor(this, at);
        this.puddles = []; this.patches = []; this.thrown = [];
        this.events.push({ type: 'checkpoint', again: true });
      }
    }
    const boss = this.anchor;
    if (boss) {
      if (boss.time < 5) this.zombies = this.zombies.filter((z) => (ZOMBIES[z.kind] as ZombieDef).boss || Math.hypot(z.x - p.x, z.z - p.z) < 14 && boss.time < 2);
      this.bossCards.update(dt);
      boss.update(dt);
    }
    // No blow is hard enough to put somebody through the gate or into the studio.
    const out = !this.gates.exit && p.x > exit.x0 && p.x < exit.x1;
    if (!out || p.z > lot.z0) { p.x = clamp(p.x, lot.x0 + 0.45, lot.x1 - 0.45); p.z = Math.min(p.z, lot.z1 - 0.45); if (!out) p.z = Math.max(p.z, lot.z0 + 0.45); }
    if (!boss || boss.alive || p.dead) return;
    p.invulnerable = Infinity;
    if (within(at.leave, p.x, p.z)) this.beatLevel();
  }
  openPlaza(): void { if (this.gates.exit) this.dropCollider(this.gates.exit); this.gates.exit = null; this.events.push({ type: 'plazaOpens' }); }

  /** The big top: its way in shuts behind the player, and a spotlight finds a man in the dark. */
  private runRing(at: BigTop, dt: number): void {
    const { player: p } = this, off = (o: { x: number; z: number }) => Math.hypot(o.x - at.x, o.z - at.z);
    if (this.sealed < 0) {
      if (p.dead || off(p) > BIGTOP.radius - 3) return;
      this.sealed = 0;
      this.gates.way = this.shutAcross({ z: at.z + BIGTOP.radius + 0.3, x0: at.x - BIGTOP.way, x1: at.x + BIGTOP.way });
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'ringShuts' });
      return;
    }
    if (!this.ringmaster) {
      // Those who got in as well are dealt with first. The others stay outside.
      if (!this.zombies.some((z) => off(z) < BIGTOP.radius)) this.sealed += dt;
      if (!p.dead && this.sealed > RING_SCENE.waits) {
        this.ringmaster = new Ringmaster(this, at);
        this.zombies = this.zombies.filter((z) => z === this.ringmaster!.zombie);
        this.puddles = []; this.patches = []; this.thrown = [];
        this.events.push({ type: 'checkpoint', again: true });
      }
    }
    const boss = this.ringmaster;
    if (boss) { this.bossCards.update(dt); boss.update(dt); }
    // No blow is hard enough to put somebody into the stands.
    const d = off(p), most = BIGTOP.radius - PLAYER.radius;
    if (d > most) { p.x = at.x + ((p.x - at.x) / d) * most; p.z = at.z + ((p.z - at.z) / d) * most; }
    if (boss && !boss.alive && !p.dead) p.invulnerable = Infinity;
  }

  /** The pool of the polar bear: its way in shuts behind the player, and the lion that hunted them all along is there first. */
  private runRink(at: Rink, dt: number): void {
    const { player: p } = this;
    if (this.sealed < 0) {
      if (p.dead || p.x < at.way.x + 2.5 || !within(at.lot, p.x, p.z)) return;
      this.sealed = 0;
      this.gates.way = this.shut(at.way);
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'rinkShuts' });
    }
    if (!this.bear) {
      // Those who got in as well are dealt with first. The others stay outside.
      if (!this.zombies.some((z) => within(at.lot, z.x, z.z))) this.sealed += dt;
      if (!p.dead && this.sealed > BEAR_SCENE.waits) {
        this.bear = new Polar(this, at);
        this.zombies = this.zombies.filter((z) => z === this.bear!.zombie);
        this.puddles = []; this.patches = []; this.thrown = [];
        this.events.push({ type: 'checkpoint', again: true });
      }
    }
    const { bear } = this;
    if (!bear) return;
    this.bossCards.update(dt);
    bear.update(dt);
    bear.keep();
    if (!bear.alive && !p.dead) p.invulnerable = Infinity;
  }
  /** The pier across the river. It begins the moment the boat gets there. */
  private runPier(at: Pier, dt: number): void {
    const { player: p } = this;
    if (!this.captain) {
      if (p.dead || !this.landed) return;
      this.sealed = 0;
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.voyage?.abandon();
      this.captain = new Captain(this, at);
      this.zombies = this.zombies.filter((z) => z === this.captain!.zombie);
      this.puddles = []; this.patches = []; this.thrown = [];
      this.events.push({ type: 'checkpoint', again: true });
    }
    const { captain } = this;
    this.bossCards.update(dt);
    captain.update(dt);
    captain.keep();
    // The boat is his from here on.
    if (this.voyage) { const { x, z, heading, y, roll, pitch } = captain.boat; Object.assign(this.voyage, { x, z, heading: (heading * 180) / Math.PI, y, roll, pitch }); this.voyage.orca = null; }
    if (!captain.alive && !p.dead) p.invulnerable = Infinity;
  }
  /** The boat is where the boss waits. Without one, whoever gets to the pier starts it. */
  private get landed(): boolean { const { voyage } = this as { voyage?: { phase: string } | null }; return !voyage || voyage.phase === 'landed'; }
  /** Something the player and bullets run into appears or goes. */
  setCover(o: { x: number; z: number }, r: number): void { this.setCollider({ kind: 'circle', x: o.x, z: o.z, r, low: false, surface: 'brick' }); }

  /** The lot at the end of a level: it shuts behind the player, and its boss drops in. */
  private runLot(lot: Lot, dt: number): void {
    const { player: p } = this;
    if (this.sealed < 0) {
      // Far enough in that the gate does not close on them.
      if (p.dead || !within(lot.lot, p.x, p.z) || p.x > lot.way.x - 3) return;
      this.sealed = 0;
      this.gates.way = this.shut(lot.way);
      this.asleep = [];
      this.zombies = this.zombies.filter((z) => Math.hypot(z.x - p.x, z.z - p.z) < 24);
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'lotShuts' });
      return;
    }
    this.sealed += dt;
    if (!this.hauler && !p.dead && this.sealed > HAULER_ENTRANCE.waits) {
      this.hauler = new Hauler(this, lot);
      this.events.push({ type: 'checkpoint', again: true });
    }
    this.bossCards.update(dt);
    if (!this.hauler) return;
    this.hauler.update(dt);
    if (this.hauler.alive) return;
    if (!p.dead) p.invulnerable = Infinity;
    if (!this.gates.exit && within(lot.leave, p.x, p.z)) this.beatLevel();
  }

  /** The roof of the garage: it shuts behind the player, and the man on duty is bitten. */
  private runRoof(roof: Roof, dt: number): void {
    const { player: p } = this, inside = (z: Zombie) => within(roof.lot, z.x, z.z);
    if (this.sealed < 0) {
      if (p.dead || !within(roof.lot, p.x, p.z) || p.x < roof.way.x + 2.4) return;
      this.sealed = 0;
      this.gates.way = this.shut(roof.way);
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'roofShuts' });
      return;
    }
    if (!this.attendant) {
      // Those who got in as well are dealt with first. The others stay behind the gate.
      if (!this.zombies.some(inside)) this.sealed += dt;
      if (p.dead || this.sealed <= ATTENDANT_SCENE.waits) return;
      this.attendant = new Attendant(this, roof);
      this.puddles = []; this.patches = []; this.thrown = [];
      this.events.push({ type: 'checkpoint', again: true });
    }
    // They are left behind as soon as nobody looks that way.
    if (this.attendant.time < 5) this.zombies = this.zombies.filter((z) => z === this.attendant!.zombie || inside(z) || Math.hypot(z.x - p.x, z.z - p.z) < 14 && this.attendant!.time < 2.5);
    this.bossCards.update(dt);
    this.attendant.update(dt);
    // No blow is hard enough to put somebody through the gate or over the wall.
    const { lot } = roof;
    for (const o of [p, ...this.zombies]) if (o === p || within(lot, o.x, o.z) || (o as Zombie).climb !== undefined || this.attendant.time > 5) { o.x = clamp(o.x, lot.x0 + 0.45, lot.x1 - 0.45); if (!(this.stairs && o === p)) o.z = clamp(o.z, lot.z0 + 0.45, lot.z1 - 0.45); }
    if (this.attendant.alive) return;
    if (!p.dead) p.invulnerable = Infinity;
    if (this.stairs && within(roof.leave, p.x, p.z)) this.beatLevel();
  }

  /** The gas station: its gate shuts behind the player, and the man who works there comes out. */
  private runStation(at: Station, dt: number): void {
    const { player: p } = this, { lot } = at, inside = (z: Zombie) => within(lot, z.x, z.z);
    if (this.sealed < 0) {
      if (p.dead || !within(lot, p.x, p.z) || p.x < at.way.x + 1.9) return;
      this.sealed = 0;
      this.gates.way = this.shut(at.way);
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'stationShuts' });
      return;
    }
    if (!this.pumper) {
      // Those who got in as well are dealt with first. The others stay behind the gate.
      if (!this.zombies.some(inside)) this.sealed += dt;
      if (p.dead || this.sealed <= PUMPER_SCENE.waits) return;
      this.pumper = new Pumper(this, at);
      this.puddles = []; this.patches = []; this.thrown = [];
      this.events.push({ type: 'checkpoint', again: true });
    }
    const boss = this.pumper;
    if (boss.time < 5) this.zombies = this.zombies.filter((z) => z === boss.zombie || Math.hypot(z.x - p.x, z.z - p.z) < 14 && boss.time < 2);
    this.bossCards.update(dt);
    boss.update(dt);
    if (p.plunge) return;
    p.x = clamp(p.x, lot.x0 + 0.45, lot.x1 - 0.45); p.z = clamp(p.z, lot.z0 + 0.45, lot.z1 - 0.45);
    if (boss.alive) return;
    if (p.dead) return;
    p.invulnerable = Infinity;
    if (!boss.beckons) return;
    p.plunge = { x: p.x, z: p.z, mx: at.hole.x, mz: at.hole.z, t: 0 };
    p.aiming = p.roll = null; p.reloading = p.spin = 0;
    this.events.push({ type: 'playerJumps', x: p.x, z: p.z });
  }

  /** The player sees nothing but the way down any more. */
  private plunge(o: NonNullable<Player['plunge']>, dt: number): void {
    const p = this.player, went = clamp((o.t = Math.min(1, o.t + dt / PLUNGE.seconds)) / 0.7, 0, 1);
    p.x = o.x + (o.mx - o.x) * went * 0.8; p.z = o.z + (o.mz - o.z) * went * 0.8;
    p.vx = p.vz = 0;
    p.heading = turnToward(p.heading, headingOf(o.mx - o.x, o.mz - o.z), 14 * dt);
    if (o.t >= 1) this.beatLevel();
  }

  /** Where the Rat King tore the grate out: a hole nobody walks over, but bullets fly over it. */
  hole: CircleCollider | null = null;
  /** A spot, or the nearest one beside the hole. */
  private beside<T extends { x: number; z: number }>(o: T): T {
    const { hole } = this, d = hole ? Math.hypot(o.x - hole.x, o.z - hole.z) : 0, least = hole ? hole.r + PLAYER.radius : 0;
    return hole && d < least ? { ...o, x: hole.x + (d ? (o.x - hole.x) / d : 1) * least, z: hole.z + (d ? (o.z - hole.z) / d : 0) * least } : o;
  }
  /** Opens it, once the player is off it. */
  private openHole(den: Den, dt: number): void {
    const { player: p } = this, x = den.x + DEN.grate.x, z = den.z + DEN.grate.z, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), least = DEN.grate.r + PLAYER.radius;
    if (d < least && !p.dead) {
      const to = Math.min(least, d + 9 * dt);
      p.x = x + (d ? dx / d : 1) * to; p.z = z + (d ? dz / d : 0) * to;
      if (to < least) return;
    }
    this.hole = { kind: 'circle', x, z, r: DEN.grate.r, low: true, surface: 'metal' };
    this.colliders.push(this.hole);
    this.nav.shut(this.hole);
    // What lay on it is thrown to its edge, as something new for the picture.
    this.pickups = this.pickups.map((o) => { const to = this.beside(o); return to === o ? o : { ...to, id: this.nextId++ }; });
  }

  /** The end of the sewers: its gate falls shut behind the player, and the rats come. */
  private runDen(den: Den, dt: number): void {
    const { player: p } = this, away = (o: { x: number; z: number }) => Math.hypot(o.x - den.x, o.z - den.z);
    if (this.sealed < 0) {
      if (p.dead || p.x < den.way.x + 1.9 || away(p) > DEN.radius) return;
      this.sealed = 0;
      this.gates.way = this.shut(den.way);
      this.asleep = [];
      if (!this.reachedBoss) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      this.events.push({ type: 'denShuts' });
      return;
    }
    if (!this.ratking) {
      // Those who got in as well are dealt with first. The others stay behind the gate.
      if (!this.zombies.some((z) => away(z) < DEN.radius)) this.sealed += dt;
      if (p.dead || this.sealed <= RAT_SCENE.waits) return;
      this.ratking = new RatKing(this, den);
      this.puddles = []; this.patches = []; this.thrown = [];
      this.events.push({ type: 'checkpoint', again: true });
    }
    const boss = this.ratking;
    if (boss.time < 5) this.zombies = this.zombies.filter((z) => z === boss.main.zombie || Math.hypot(z.x - p.x, z.z - p.z) < 14 && boss.time < 2);
    this.bossCards.update(dt);
    boss.update(dt);
    if (boss.anger > 0 && !this.hole) this.openHole(den, dt);
    this.runCurrent(dt);
    const d = away(p), most = DEN.radius - PLAYER.radius;
    if (d > most) { p.x = den.x + ((p.x - den.x) / d) * most; p.z = den.z + ((p.z - den.z) / d) * most; }
    if (boss.alive || p.dead) return;
    p.invulnerable = Infinity;
    const x = den.x + DEN.ladder.x, z = den.z + DEN.ladder.z;
    if (!boss.open || p.climb || p.roll || Math.hypot(p.x - x, p.z - z) > CLIMB.near) return;
    p.climb = { x, z, up: 0 };
    p.aiming = null; p.reloading = p.spin = 0;
    this.events.push({ type: 'playerClimbs', x, z });
  }

  /** Up the ladder, until there is nothing left of the player to see. */
  private climb(o: NonNullable<Player['climb']>, dt: number): void {
    const p = this.player, near = 1 - Math.exp(-9 * dt);
    p.x += (o.x - p.x) * near; p.z += (o.z + 0.35 - p.z) * near;
    p.vx = p.vz = 0;
    p.heading = turnToward(p.heading, Math.PI, 9 * dt);
    if (Math.abs(angleDelta(p.heading, Math.PI)) > 0.3) return;
    o.up = Math.min(CLIMB.high, o.up + (CLIMB.high / CLIMB.seconds) * dt);
    if (o.up >= CLIMB.high) this.beatLevel();
  }

  // ---- the water in the round chamber

  /** Metres of water over whatever a spot is made of: floor, steps, slab or rubble. */
  depthAt(x: number, z: number): number {
    const { ratking } = this;
    if (!ratking) return 0;
    const dx = x - ratking.den.x, dz = z - ratking.den.z;
    return Math.hypot(dx, dz) > DEN.radius + 0.5 ? 0 : Math.max(0, ratking.level(Math.hypot(dx, dz)) - denHeight(dx, dz, ratking.smashed));
  }
  /** Share of the player's speed that the water leaves. */
  private get wade(): number {
    const d = this.depthAt(this.player.x, this.player.z), { knee, waist } = DEN.water, { slows, least } = FLOOD;
    if (d <= least) return 1;
    return d < knee ? 1 + (slows.knee - 1) * clamp((d - least) / (knee - least - 0.05), 0, 1) : slows.knee + (slows.waist - slows.knee) * clamp((d - knee) / (waist - knee), 0, 1);
  }

  /** Where a leap that way would land: on the nearest slab in reach that still stands. Null if there is none, or the player is not on one. */
  leapFrom(x: number, z: number): { x: number; z: number } | null {
    const { ratking, player: p } = this;
    if (!ratking || ratking.water < LEAP.water) return null;
    const { den, smashed } = ratking, here = { x: p.x - den.x, z: p.z - den.z };
    if (denHeight(here.x, here.z, smashed) < SLAB.top - 0.3) return null;
    const from = DEN.slabs.reduce((best, s, i) => (Math.hypot(s.x - here.x, s.z - here.z) < Math.hypot(DEN.slabs[best].x - here.x, DEN.slabs[best].z - here.z) ? i : best), 0);
    let best: { x: number; z: number } | null = null, bestOff = LEAP.wide;
    DEN.slabs.forEach((s, i) => {
      if (i === from || smashed[i]) return;
      // The spot on it nearest to the player, a little way in from its edge.
      const a = (s.angle * Math.PI) / 180, dx = here.x - s.x, dz = here.z - s.z, w = SLAB.wide / 2 - LEAP.inside, d = SLAB.deep / 2 - LEAP.inside;
      const along = clamp(dx * Math.sin(a) + dz * Math.cos(a), -w, w), out = clamp(dx * Math.cos(a) - dz * Math.sin(a), -d, d);
      const to = { x: s.x + along * Math.sin(a) + out * Math.cos(a), z: s.z + along * Math.cos(a) - out * Math.sin(a) };
      const off = Math.abs(angleDelta(headingOf(x, z), headingOf(to.x - here.x, to.z - here.z)));
      if (Math.hypot(to.x - here.x, to.z - here.z) <= LEAP.far && off < bestOff) { bestOff = off; best = { x: den.x + to.x, z: den.z + to.z }; }
    });
    return best;
  }

  /** Pulses still to come from a broken power unit, and seconds until the next. */
  private pulses: { x: number; z: number; left: number; wait: number }[] = [];
  private conducting = false;
  /** Electricity gets to everybody who stands in the water, whoever it was meant for. */
  private conduct(from: { x: number; z: number }, boss: number, player: number, but: Zombie | null = null): void {
    const { ratking, player: p } = this;
    if (!ratking || ratking.water < FLOOD.least || this.conducting) return;
    this.conducting = true;
    this.events.push({ type: 'currentRuns', x: from.x, z: from.z });
    // Under the surface it is still in the water.
    for (const z of [...this.zombies]) {
      if (z === but || z.kind === 'rattail' || z.health <= 0) continue;
      const b = ratking.bodies.find((o) => o.zombie === z);
      if (b ? ratking.height(b) > 0.4 || ((b.act === 'pipe' || b.act === 'drop') && b.phase === 'hit') : this.depthAt(z.x, z.z) < 0.05) continue;
      const { under } = z;
      z.under = false;
      this.damageZombie(z, 0, z.heading, 0, null, { electric: boss });
      z.under = under;
    }
    if (!p.dead && !p.roll && this.depthAt(p.x, p.z) > FLOOD.least) this.damagePlayer(0, { electric: player }, true);
    this.conducting = false;
  }
  private runCurrent(dt: number): void {
    for (const o of this.pulses) if ((o.wait -= dt) <= 0) { o.wait += CURRENT.every; o.left--; this.conduct(o, CURRENT.boss, CURRENT.player); }
    this.pulses = this.pulses.filter((o) => o.left > 0);
    for (const o of this.objects) if (o.wired && live(o) && this.ratking!.water > FLOOD.least && (o.mends = (o.mends ?? CURRENT.mends) - dt) <= 0) { o.health = o.harm.health; o.mends = undefined; }
  }
  /** The power units of the chamber are as good as new. */
  mendUnits(): void { for (const o of this.objects) if (o.wired) { o.health = o.harm.health; o.mends = undefined; } }

  /** A rat falls off the boss. */
  shed(x: number, z: number, radius: number): void {
    const a = this.rng() * Math.PI * 2, speed = (BROOD.near + this.rng() * (BROOD.far - BROOD.near)) / BROOD.flight, o = this.addZombie('rat', x + Math.sin(a) * radius, z + Math.cos(a) * radius, 'thrown');
    o.heading = a; o.timer = BROOD.flight;
    o.kx = Math.sin(a) * speed; o.kz = Math.cos(a) * speed;
  }
  /** The water gets too deep for the loose ones. */
  drown(): void { for (const o of [...this.zombies]) if (o.kind === 'rat') { if (o.state === 'thrown') o.state = 'chase'; this.damageZombie(o, 1e6, o.heading, 0, null, {}, 0); } }

  /** A gas can comes to rest. Returns its id. */
  dropCan(x: number, z: number): number {
    const shape = propCollider({ prop: 'gascan', x, z }), id = this.nextId++;
    this.objects.push({ id, prop: 'gascan', x, z, shape, harm: PROPS.gascan.harm, health: PROPS.gascan.harm.health, ailing: healthy(), loose: true });
    this.colliders.push(shape);
    this.unstick(this.player);
    return id;
  }

  /** The pump goes up, with every can still lying about, and leaves nothing to bump into. */
  blowPump({ pump, hole }: Station): void {
    for (const o of this.objects) if (o.prop === 'gascan') o.fuse ??= 0.05 + this.rng() * 0.3;
    for (const c of this.colliders.filter((c) => c.x === pump.x && c.z === pump.z)) this.colliders.splice(this.colliders.indexOf(c), 1);
    this.patches = this.patches.filter((o) => Math.hypot(o.x - hole.x, o.z - hole.z) > hole.rx + 2.4);
    this.puddles = [];
    const past = (o: { x: number; z: number }) => ((o.x - hole.x) / hole.rx) ** 2 + ((o.z - hole.z) / hole.rz) ** 2 > 1;
    this.pickups = this.pickups.filter(past);
    this.stashes = this.stashes.filter(past);
  }

  openRoof(): void { this.stairs = true; this.events.push({ type: 'roofOpens' }); }

  /** Takes a car off the ground, or puts it back. Zombies find their way round those that stand. */
  liftCar(c: RoofCar): void {
    const at = this.colliders.indexOf(c.shape);
    if (at < 0) return;
    this.colliders.splice(at, 1);
    this.nav.open(c.shape, this.colliders);
  }
  setCar(c: RoofCar): void {
    c.state = 'parked';
    this.colliders.push(c.shape);
    this.nav.shut(c.shape);
    this.unstick(this.player);
  }

  /** Something this heavy leaves nothing alive of a common zombie. */
  trample(x: number, z: number, radius: number): void {
    for (const o of [...this.zombies]) {
      const { boss, radius: r }: ZombieDef = ZOMBIES[o.kind];
      if (!boss && reachable(o) && Math.hypot(o.x - x, o.z - z) < radius + r) this.damageZombie(o, 1e6, headingOf(o.x - x, o.z - z), 7, null, {}, 0);
    }
  }

  /** All common zombies drop dead at once, also those still low on a wall, where nothing else reaches them. */
  dropAll(x: number, z: number): void {
    for (const o of [...this.zombies]) {
      if ((ZOMBIES[o.kind] as ZombieDef).boss) continue;
      if (o.climb !== undefined) o.climb = Math.max(o.climb, SWARM.exposed);
      this.damageZombie(o, 1e6, headingOf(o.x - x, o.z - z), 2, null, {}, 0);
    }
  }

  /** A blow of a boss, which a roll goes right under. `knock` throws the player away from it. */
  bossStrike(by: Zombie, damage: number, knock: number, from: { x: number; z: number }): 'hit' | 'missed' | 'none' {
    const p = this.player;
    if (p.dead) return 'none';
    if (p.roll) { this.bossCards.dodged(); return 'missed'; }
    if (p.invulnerable > 0) return 'none';
    this.strikeBack(this.damagePlayer(damage * this.bossCards.taken()), by);
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz) || 1;
    if (knock) { p.vx = (dx / d) * knock; p.vz = (dz / d) * knock; }
    return 'hit';
  }

  openLot(): void {
    const at = this.gates.exit ? this.colliders.indexOf(this.gates.exit) : -1;
    if (at >= 0) this.colliders.splice(at, 1);
    this.gates.exit = null;
    this.events.push({ type: 'lotOpens' });
  }

  /** The lot's boss comes down so hard that nobody else is left standing. */
  sweep(x: number, z: number): void {
    for (const o of [...this.zombies]) {
      const def: ZombieDef = ZOMBIES[o.kind];
      if (def.boss) continue;
      // Nothing that lives inside one gets out.
      if (def.bursts || o.state === 'thrown') { this.zombies.splice(this.zombies.indexOf(o), 1); this.events.push({ type: 'burst', id: o.id, kind: o.kind, x: o.x, z: o.z, radius: 1 }); continue; }
      this.damageZombie(o, 1e6, headingOf(o.x - x, o.z - z), 9, null, {}, 0);
    }
  }

  /** Lets go of a body that was pushed into something. */
  private around: { from: readonly Collider[]; many: number; last?: Collider; at: number; x: number; z: number; list: Collider[] } | null = null;
  /**
   * What somebody can bump into. Most of a level is far from the player, and so from nearly everybody who moves, so for all of them it is
   * looked through only once a step. Those farther out get the whole list.
   */
  private solids(o: { x: number; z: number }): readonly Collider[] {
    const { player: p, colliders: all } = this;
    if (Math.abs(o.x - p.x) > REACHES || Math.abs(o.z - p.z) > REACHES) return all;
    let near = this.around;
    if (!near || near.from !== all || near.many !== all.length || near.last !== all[all.length - 1] || near.at !== this.time || near.x !== p.x || near.z !== p.z) {
      const wide = REACHES + 6;
      near = this.around = { from: all, many: all.length, last: all[all.length - 1], at: this.time, x: p.x, z: p.z, list: all.filter((c) => {
        if (c.kind === 'woods') return true;
        const far = wide + (c.kind === 'box' ? c.hx + c.hz : c.r);
        return Math.abs(c.x - p.x) < far && Math.abs(c.z - p.z) < far;
      }) };
    }
    return near.list;
  }

  unstick(p: { x: number; z: number }): void { resolveCircle(this.colliders, p, PLAYER.radius); }

  /** A drop of what runs out of the lot's boss. */
  trail(x: number, z: number): void { this.puddles.push({ id: this.nextId++, x, z, age: 0, trail: true }); }

  /** Everything about the boss: when it comes, what it does, and the way out once it is dead. */
  private runBoss(dt: number): void {
    this.calm = this.staged ? 0 : this.calm + dt;
    if (this.level.lot) { this.runLot(this.level.lot, dt); return; }
    if (this.level.roof) { this.runRoof(this.level.roof, dt); return; }
    if (this.level.station) { this.runStation(this.level.station, dt); return; }
    if (this.level.den) { this.runDen(this.level.den, dt); return; }
    if (this.level.plaza) { this.runPlaza(this.level.plaza, dt); return; }
    if (this.level.ring) { this.runRing(this.level.ring, dt); return; }
    if (this.level.rink) { this.runRink(this.level.rink, dt); return; }
    if (this.level.pier) { this.runPier(this.level.pier, dt); return; }
    const { span, player: p } = this;
    if (!span) return;
    if (this.onSpan && !this.boss) {
      if (!this.reachedBoss && !p.dead) { this.reachedBoss = true; this.events.push({ type: 'checkpoint', again: false }); }
      // What is left of the woods stays there. Only those already on the bridge fight on.
      this.asleep = [];
      this.zombies = this.zombies.filter((z) => z.x > span.x - 2 || Math.hypot(z.x - p.x, z.z - p.z) < 19);
      const on = p.x - span.x, here = this.zombies.some((z) => z.x > span.x);
      if (!p.dead && on > ENTRANCE.from && (!here || on > ENTRANCE.latest)) {
        this.zombies = []; this.thrown = this.thrown.filter((t) => t.x1 > span.x);
        this.boss = new Boss(this, span);
        this.events.push({ type: 'checkpoint', again: true });
      }
    }
    if (this.onSpan) span.update(this.boss ? this.boss.x : span.x);
    this.boss?.update(dt);
    span.fly(dt, (car) => {
      if (p.roll && car.thrown!.missed) return 'none';
      return this.boss?.phase === 'fight' ? this.boss.strike(ATTACKS.car.damage) : 'none';
    });
    this.bossCards.update(dt);
    if (this.boss?.deadFor === -1 || !this.boss) return;
    // Nothing can take it away any more.
    if (!p.dead) p.invulnerable = Infinity;
    if (p.x > span.finish() + END.leave) this.beatLevel();
  }

  /** The level is won, whether or not the player has walked out of it yet. */
  get won(): boolean { return this.beaten || (this.foe?.deadFor ?? -1) >= 0; }

  /** Acid of a boss, and what it does to those things on the bridge that can break. */
  pour(x: number, z: number): void { this.puddles.push({ id: this.nextId++, x, z, age: 0, boss: true }); }

  newId(): number { return this.nextId++; }

  /** Takes an object out of the street without a trace. */
  clearObject(o: StreetObject): void {
    this.objects.splice(this.objects.indexOf(o), 1);
    const at = this.colliders.indexOf(o.shape);
    if (at >= 0) this.colliders.splice(at, 1);
  }

  /** More than anything could take: it explodes, or falls to pieces. */
  breakObject(o: StreetObject): void {
    if (explosive(o.prop)) { this.detonate(o); return; }
    this.clearObject(o);
    this.events.push({ type: 'smashed', id: o.id, prop: o.prop, x: o.x, z: o.z });
  }

  /** Share of its speed that a head of a boss has left. */
  headPace(z: Zombie): number { return this.paceOf(z) * (z.slowed > 0 ? 1 - (this.progression.effect('slowOnHit')?.slow ?? 0) : 1); }

  /** Armor with thorns hurts whoever struck it. */
  strikeBack(armored: boolean, from: Zombie | null): void {
    const thorns = armored && from && from.health > 0 ? this.progression.effect('armorThorns') : null;
    if (thorns) this.damageZombie(from!, thorns.damage, -Math.PI / 2, 0, null);
  }

  /**
   * A ramp is on both floors it joins, see Ramp. Halfway up or down the player goes over to the other one, with all that is on it.
   * Zombies on a ramp are always where the player would see them. On ramps that are not in sight they change over halfway as well.
   */
  private changeFloors(): void {
    const { level, player: p } = this, { storeys } = level;
    if (!storeys) return;
    const mine = storeys.ramps.find((r) => within(r, p.x, p.z));
    if (mine) {
      // Not at the same spot both ways, or someone who stops there would flicker between them.
      const way = p.z - (mine.z0 + mine.z1) / 2, dx = mine.copy;
      if (dx > 0 ? way < -CHANGE : way > CHANGE) {
        const here = (o: { x: number; z: number }) => within(mine, o.x, o.z);
        for (const o of [...this.pickups, ...this.puddles, ...this.patches].filter(here)) o.x += dx;
        for (const t of this.thrown) if (within(mine, t.x1, t.z1)) { t.x0 += dx; t.x1 += dx; }
        p.x += dx;
        this.events.push({ type: 'floor', dx, from: mine });
      }
    }
    const now = floorOf(level, p.x);
    for (const z of this.zombies) {
      const r = storeys.ramps.find((r) => within(r, z.x, z.z));
      if (!r) continue;
      const floor = floorOf(level, z.x), other = floor + Math.sign(r.copy), high = z.z < (r.z0 + r.z1) / 2;
      if (floor !== now && (other === now || high === r.copy > 0)) z.x += r.copy;
    }
  }

  private checkGoal(): void {
    const { goal } = this.level, p = this.player;
    if (hasBoss(this.level)) return; // Only the way out behind a dead boss ends such a level.
    if ('reach' in goal && p.x > goal.reach.x0 && p.x < goal.reach.x1 && p.z > goal.reach.z0 && p.z < goal.reach.z1) this.beatLevel();
  }

  private unpack(c: Carried): void {
    const p = this.player;
    this.progression.restore(c.level, c.xp, c.pending, c.upgrades);
    p.weapons = c.weapons.map((w) => ({ ...w }));
    p.current = Math.max(0, p.weapons.findIndex((w) => w.id === c.weapon));
    p.throwables = { ...c.throwables };
    p.throwable = c.throwable;
    p.health = this.progression.stats.maxHealth;
    p.armor = Math.min(this.progression.stats.maxArmor, c.armor);
  }

  /** What the player would take into the next level. */
  carry(): Carried {
    const p = this.player, xp = this.progression;
    return {
      weapons: p.weapons.map((w) => ({ ...w })), weapon: this.weapon.id, throwables: { ...p.throwables }, throwable: p.throwable, armor: p.armor,
      level: xp.level, xp: xp.xp, pending: xp.pendingChoices, upgrades: xp.upgrades,
    };
  }

  beatLevel(): void { if (!this.player.dead) this.beaten = true; }

  get weapon(): CarriedWeapon { return this.player.weapons[this.player.current]; }

  magCapacity(id: WeaponId): number {
    return Math.max(1, Math.round(WEAPONS[id].magSize * this.progression.stats.magSize));
  }

  /** Advances the game. Keep dt at or below about 1/30 s. */
  step(input: PlayerInput, dt: number): void {
    if (this.opening !== null) {
      this.opening += dt;
      if (input.dodge) this.opening = skipTo(this.opening);
      if (this.opening >= OPENING.ends) this.opening = null;
      return;
    }
    this.time += dt;
    if (!this.won && !this.player.dead && this.foe?.phase !== 'enter') { this.runTime += dt; if (this.foe) this.fightTime += dt; }
    input = this.held(input, dt);
    if (this.attendant?.holds) {
      if (input.dodge) this.attendant.skip();
      input = NO_INPUT;
    }
    if (this.pumper?.holds) {
      if (input.dodge) this.pumper.skip();
      input = NO_INPUT;
    }
    if (this.pumper?.guides && !this.player.dead) {
      // Nothing holds the player up on the way to where it is safe to watch from.
      this.player.ailing = healthy();
      const to = this.pumper.guide(), { x, z } = this.pumper;
      input = { ...NO_INPUT, moveX: to?.x ?? 0, moveZ: to?.z ?? 0, aimX: x - this.player.x, aimZ: z - this.player.z };
    }
    if (this.player.plunge) { this.plunge(this.player.plunge, dt); input = NO_INPUT; }
    if (this.ratking?.holds) {
      if (input.dodge) this.ratking.skip();
      input = NO_INPUT;
    }
    if (this.anchor?.holds) {
      if (input.dodge) this.anchor.skip();
      input = NO_INPUT;
    }
    if (this.ringmaster?.holds) {
      if (input.dodge) this.ringmaster.skip();
      input = NO_INPUT;
    }
    if (this.bear?.holds) {
      if (input.dodge) this.bear.skip();
      input = NO_INPUT;
    }
    if (this.captain?.holds) {
      if (input.dodge) this.captain.skip();
      input = NO_INPUT;
    }
    // Hooked on his anchor, all they can do is shoot, or roll off it.
    if (this.captain?.reels) { if (input.dodge && !this.player.roll) this.captain.slip(); else input = { ...input, moveX: 0, moveZ: 0, aimThrow: false }; }
    // On its tail the player can still aim and shoot, and nothing else.
    if (this.ratking?.holder) input = { ...input, moveX: 0, moveZ: 0, dodge: false, aimThrow: false };
    if (this.player.climb) { this.climb(this.player.climb, dt); input = NO_INPUT; }
    if (!this.player.dead) {
      this.ailPlayer(dt);
    }
    if (!this.player.dead && !this.player.plunge && !this.player.climb) {
      this.startRoll(input, dt);
      const p = this.player, rolling = !!p.roll;
      this.aimThrowable(rolling ? { ...input, aimThrow: false } : input, dt);
      this.movePlayer(input, dt);
      this.changeFloors();
      if (pace(p.ailing) > 0 && !p.aiming) this.updateWeapon(p.throwHeld || rolling ? { ...input, fire: false } : input, dt);
      // A trigger held through a roll has not been pulled again.
      if (rolling) p.triggerHeld = input.fire;
      this.collectPickups();
      this.checkGoal();
      if (!this.cornered) { this.rouse(); this.jump(); this.unfold(); }
      // Nobody else joins the fight with a boss.
      if (this.wave) this.runWaves(this.wave, dt); else if (!this.cornered) this.runDirector(dt);
    }
    // The lot's boss finds his own way, and nobody else is left to need one.
    if (!this.hauler && !this.pumper && !this.anchor && !this.ringmaster && !this.bear && !this.captain) this.nav.setTarget(this.player.x, this.player.z, this.sight);
    this.fair?.update(dt);
    this.zoo?.update(dt);
    this.docks?.update(dt);
    this.voyage?.update(dt);
    this.updateZombies(dt);
    if (this.flying.length) updateFlying(this, dt);
    if (this.balloons.length) updateBalloons(this, dt);
    this.runBoss(dt);
    this.updatePuddles(dt);
    this.updateThrown(dt);
    this.updatePatches(dt);
    this.updateObjects(dt);
    for (const p of this.pickups) p.life -= dt;
    this.pickups = this.pickups.filter((p) => p.life > 0);
  }

  /** Returns everything that happened since the last call. */
  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  addZombie(kind: ZombieId, x: number, z: number, state: ZombieState = 'chase'): Zombie {
    const health = ZOMBIES[kind].health * this.strength.health;
    const zombie: Zombie = {
      id: this.nextId++, kind, x, z, heading: this.rng() * Math.PI * 2, health, fullHealth: health,
      state, timer: 0, kx: 0, kz: 0, pace: (0.88 + this.rng() * 0.24) * this.strength.speed,
      slowed: 0, under: !!(ZOMBIES[kind] as ZombieDef).lurks && this.wet(x, z) > AFLOAT, wait: 0, charging: false, ailing: healthy(),
    };
    if ((ZOMBIES[kind] as ZombieDef).gut) zombie.gut = { open: false, x, z };
    if (kind === 'courier') zombie.riding = true;
    if (kind === 'vendor') zombie.cart = 1;
    outfit(zombie);
    perch(zombie);
    this.zombies.push(zombie);
    return zombie;
  }

  /** Null for ammo that has to wait until the player is near and has a gun for it, or that nobody could use. */
  addPickup(kind: PlacedKind, x: number, z: number, life = Infinity): Pickup | null {
    if (this.owns(kind)) kind = this.supplies(x, z);
    if ('item' in kind && (kind.item === 'ammo' || kind.item === 'allammo')) {
      const stash = { x, z, all: kind.item === 'allammo' };
      if (life === Infinity) { this.stashes.push(stash); return null; }
      const ammo = this.ammoFor(stash);
      if (!ammo) return null;
      kind = { ammo };
    }
    const pickup = this.beside({ id: this.nextId++, kind: kind as PickupKind, x, z, life });
    this.pickups.push(pickup);
    return pickup;
  }

  /** Settles which gun the boxes of ammo near the player are for. So none is ever for a gun they lack, and each is for the one that needs it most. */
  private stock(): void {
    if (!this.stashes.length || !this.fed.length) return;
    const away = this.seenFrom(), near = this.stashes.filter((o) => away(o) < STOCK_RANGE);
    if (!near.length) return;
    this.stashes = this.stashes.filter((o) => !near.includes(o));
    for (const o of near) this.addPickup({ ammo: this.ammoFor(o)! }, o.x, o.z);
  }

  /** The guns the player has that boxes of ammo are for. */
  private get fed(): CarriedWeapon[] { return this.player.weapons.filter((w) => WEAPONS[w.id].ammoPerBox > 0); }

  /** The gun with the least ammo for its size, counting the boxes that already lie nearby. Null if the player has none that takes any. */
  private ammoFor({ x, z, all }: { x: number; z: number; all: boolean }): WeaponId | 'all' | null {
    const lying = (id: WeaponId) => this.pickups.filter((o) => 'ammo' in o.kind && o.kind.ammo === id && Math.hypot(o.x - x, o.z - z) < STOCK_RANGE).length;
    const [least] = this.fed.map(({ id, mag, reserve }) => ({ id, share: (mag + reserve + lying(id) * WEAPONS[id].ammoPerBox) / WEAPONS[id].maxReserve })).sort((a, b) => a.share - b.share);
    return least ? (all ? 'all' : least.id) : null;
  }

  /** A gun the player already has is never offered. */
  private owns(kind: PlacedKind): boolean { return 'weapon' in kind && this.player.weapons.some((w) => w.id === kind.weapon); }

  /** What lies in place of such a gun: ammo or a medkit, whichever is farther from the next one of its kind. Armor stays rare. */
  private supplies(x: number, z: number): PlacedKind {
    const away = (list: { x: number; z: number }[]) => Math.min(...list.map((o) => Math.hypot(o.x - x, o.z - z)));
    const medkits = this.pickups.filter((o) => 'item' in o.kind && o.kind.item === 'medkit'), ammo = [...this.stashes, ...this.pickups.filter((o) => 'ammo' in o.kind)];
    return { item: away(medkits) > away(ammo) ? 'medkit' : 'ammo' };
  }

  /** Guns that still lie around when the player gets the same one turn into supplies, as something new for the picture. */
  private swapOwned(): void {
    const owned = this.pickups.filter((o) => this.owns(o.kind));
    if (!owned.length) return;
    this.pickups = this.pickups.filter((o) => !owned.includes(o));
    for (const o of owned) this.addPickup(o.kind, o.x, o.z, o.life);
  }

  // ---- level up

  /** Seconds since a boss came in, died or lost a head. The cards wait until all of it has been seen. */
  private calm = Infinity;
  private get staged(): boolean { return ['enter', 'dying'].includes(this.foe?.phase ?? ''); }
  get cardsWait(): boolean { return this.staged || this.calm < CARDS_WAIT; }

  /** Deals the next cards when a level up is waiting. The caller stops stepping until one is chosen. */
  openOffer(): boolean {
    const xp = this.progression;
    if (this.player.dead || xp.pendingChoices <= 0) return false;
    this.offer ??= makeOffer({
      level: xp.choiceLevel, stacks: (id) => xp.stacks(id), weapons: this.player.weapons.map((w) => w.id), declined: this.declined, boss: hasBoss(this.level) && !this.won,
    }, this.rng);
    return true;
  }

  chooseCard(index: number): void {
    const cards = this.offer;
    if (!cards || index < 0 || index >= cards.length) return;
    const chosen = cards[index];
    this.offer = null;
    this.progression.pendingChoices--;
    this.declined = new Set(cards.flatMap((c) => (c && c !== chosen ? [c.id] : [])));
    if (!chosen) {
      this.heal(OFFER.filler.heal);
      for (let i = 0; i < OFFER.filler.ammoBoxes; i++) this.addAmmo();
      return;
    }
    this.progression.take(chosen);
    const p = this.player, { maxHealth, maxArmor } = this.progression.stats;
    p.health = Math.min(p.health, maxHealth);
    this.heal(chosen.onTake?.heal ?? 0);
    p.armor = Math.min(maxArmor, p.armor + (chosen.onTake?.armor ?? 0));
  }

  private heal(amount: number): number {
    const p = this.player, gain = Math.max(0, Math.min(amount, this.progression.stats.maxHealth - p.health));
    p.health += gain;
    return gain;
  }

  // ---- player

  private startRoll(input: PlayerInput, dt: number): void {
    const p = this.player;
    p.rollWait = Math.max(0, p.rollWait - dt);
    p.rollAsked = input.dodge ? DODGE.early : Math.max(0, p.rollAsked - dt);
    if (p.roll || p.rollAsked <= 0 || p.rollWait > 0 || pace(p.ailing) === 0) return;
    const len = Math.hypot(input.moveX, input.moveZ);
    const x = len > 0.01 ? input.moveX / len : -Math.sin(p.heading), z = len > 0.01 ? input.moveZ / len : -Math.cos(p.heading), hop = this.bear?.hop(x, z) ?? this.captain?.hop(x, z), to = hop ?? this.leapFrom(x, z);
    // Up to the waist in water nobody rolls anywhere.
    if (!to && this.depthAt(p.x, p.z) > FLOOD.deep) return;
    p.rollAsked = 0;
    this.letGo();
    if (to) {
      const far = Math.hypot(to.x - p.x, to.z - p.z) || 1;
      p.roll = { x: (to.x - p.x) / far, z: (to.z - p.z) / far, done: 0, hit: [], leap: { x0: p.x, z0: p.z, x1: to.x, z1: to.z, seconds: hop ? (this.captain ? JUMP : HOP).seconds * Math.max(0.8, far / 5) : LEAP.seconds * Math.max(1, far / 7) } };
      this.events.push({ type: 'playerLeaps', x: p.x, z: p.z, x1: to.x, z1: to.z });
    } else {
      p.roll = { x, z, done: 0, hit: [] };
      this.events.push({ type: 'dodge', heading: headingOf(x, z) });
    }
    const slow = this.progression.effect('slowOnDodge');
    if (slow && p.invulnerable <= slow.window && (this.zombies.some((z) => this.aboutToHit(z, slow.window)) || this.boss?.threatens(slow.window) || this.hauler?.threatens(slow.window) || this.attendant?.threatens(slow.window) || this.pumper?.threatens(slow.window) || this.ratking?.threatens(slow.window) || this.anchor?.threatens(slow.window) || this.bear?.threatens(slow.window) || this.captain?.threatens(slow.window) || this.ringmaster?.threatens(slow.window))) {
      this.bulletTime = slow.seconds;
      this.events.push({ type: 'bulletTime', seconds: slow.seconds });
    }
  }

  /** Whether a zombie would hurt the player within some seconds if they stayed where they are. */
  private aboutToHit(z: Zombie, within: number): boolean {
    const p = this.player, def: ZombieDef = ZOMBIES[z.kind], own = within * this.paceOf(z), gap = this.gapTo(z), [front] = parts(z);
    if (own <= 0 || z.under || def.boss) return false;
    if (z.state === 'windup' && z.riding) return false; // He only rings his bell.
    const run = z.state === 'leap' ? def.leaps?.speed : z.state === 'charge' ? def.charges?.speed ?? (z.riding ? COURIER.speed : CART.ram) : undefined;
    if (run) return rayCircle(front.x, front.z, Math.sin(z.heading), Math.cos(z.heading), p.x, p.z, def.radius + PLAYER.radius + 0.12) <= run * Math.min(own, z.timer);
    if (z.state !== 'windup' || def.leaps || z.charging || z.timer > own) return false;
    if (def.gut) return !!z.gut?.open && Math.hypot(p.x - z.gut.x, p.z - z.gut.z) < def.gut.radius + PLAYER.radius;
    return def.bursts ? this.inBlast(z, p, def.bursts.radius + PLAYER.radius) : gap < def.reach + 0.25;
  }

  /** Bowling Ball: whoever the player rolls into falls over, once for each roll. */
  private bowl(roll: NonNullable<Player['roll']>): void {
    const p = this.player, ball = this.progression.effect('rollDamage');
    if (!ball) return;
    // Walk a copy, because a kill takes them off the list.
    for (const z of [...this.zombies]) {
      const def: ZombieDef = ZOMBIES[z.kind], dx = z.x - p.x, dz = z.z - p.z;
      if (!reachable(z) || def.boss || roll.hit.includes(z.id) || this.gapTo(z) > 0) continue;
      roll.hit.push(z.id);
      this.damageZombie(z, ball.damage, headingOf(dx, dz), BOWL_KNOCKBACK, null);
      this.events.push({ type: 'bowled', id: z.id, x: z.x, z: z.z });
      // Nothing stops a body that is about to burst.
      if (z.riding) { if (z.health > 0) this.unseat(z); } else if (z.health > 0 && reachable(z) && !def.gut && !def.swarms && !(def.bursts && z.state === 'windup')) { z.state = 'down'; z.timer = KNOCKED_DOWN; }
    }
  }

  /** Moves the player along the roll. It starts fast and ends at about a run. */
  private rollOn(roll: NonNullable<Player['roll']>, dt: number): void {
    if (roll.leap) { this.leapOn(roll, roll.leap, dt); return; }
    const p = this.player, { distance, seconds, start, end } = DODGE, far = (t: number) => distance * (start * t - ((start - end) / 2) * t * t);
    const was = roll.done, now = (roll.done = Math.min(1, was + dt / seconds)), step = far(now) - far(was), speed = (distance / seconds) * (start - (start - end) * now);
    p.x += roll.x * step; p.z += roll.z * step;
    p.vx = roll.x * speed; p.vz = roll.z * speed;
    if (now < 1) return;
    p.roll = null;
    p.rollWait = DODGE.wait * this.progression.stats.rollWait;
  }

  private leapOn(roll: NonNullable<Player['roll']>, { x0, z0, x1, z1, seconds }: NonNullable<NonNullable<Player['roll']>['leap']>, dt: number): void {
    const p = this.player, t = (roll.done = Math.min(1, roll.done + dt / seconds));
    p.x = x0 + (x1 - x0) * t; p.z = z0 + (z1 - z0) * t;
    p.vx = ((x1 - x0) / seconds) * 0.5; p.vz = ((z1 - z0) / seconds) * 0.5;
    if (t < 1) return;
    p.vx = p.vz = 0;
    p.roll = null;
    p.rollWait = DODGE.wait * this.progression.stats.rollWait;
  }

  private movePlayer(input: PlayerInput, dt: number): void {
    const p = this.player, { spinMove = 1, cuts }: WeaponDef = WEAPONS[this.weapon.id];
    const speed = this.progression.stats.moveSpeed * (1 - (1 - spinMove) * p.spin) * pace(p.ailing) * this.wade * (this.sawing > 0 ? cuts?.bogs ?? 1 : 1);
    this.sawing = Math.max(0, this.sawing - dt);
    if (p.roll) this.rollOn(p.roll, dt);
    else {
      const len = Math.hypot(input.moveX, input.moveZ), scale = len > 1 ? 1 / len : 1;
      const blend = 1 - Math.exp(-14 * (this.docks && onSlick(p.x, p.z) ? SLIP.grip : 1) * dt);
      p.vx += (input.moveX * scale * speed - p.vx) * blend;
      p.vz += (input.moveZ * scale * speed - p.vz) * blend;
      if (speed === 0) p.vx = p.vz = 0;
      p.x += p.vx * dt; p.z += p.vz * dt;
    }
    resolveCircle(this.colliders, p, PLAYER.radius);
    if (p.roll) this.bowl(p.roll);
    p.invulnerable = Math.max(0, p.invulnerable - dt);

    const aimX = p.aiming?.x ?? input.aimX, aimZ = p.aiming?.z ?? input.aimZ;
    if (speed > 0 && Math.hypot(aimX, aimZ) > 0.01) {
      p.heading = turnToward(p.heading, headingOf(aimX, aimZ), 26 * dt);
    }
  }

  /** Letting go of the aim puts the throwable away. Only pulling the trigger meanwhile throws it. */
  private aimThrowable(input: PlayerInput, dt: number): void {
    const p = this.player, pulled = input.fire && !p.triggerHeld && !p.throwHeld;
    p.throwWait = Math.max(0, p.throwWait - dt);
    if (!input.fire) p.throwHeld = false;
    if (input.cycleThrowable) this.nextThrowable();
    if (!input.aimThrow || p.throwables[p.throwable] <= 0 || pace(p.ailing) === 0) { p.aiming = null; return; }
    // The barrels of a minigun run down meanwhile, and a trigger still held from shooting throws nothing.
    p.spin = Math.max(0, p.spin - dt / SPIN_DOWN);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.triggerHeld = input.fire;
    const at = p.aiming ??= { x: Math.sin(p.heading) * THROW.start, z: Math.cos(p.heading) * THROW.start };
    if (input.throwAt) { at.x = input.throwAt.x; at.z = input.throwAt.z; } else {
      const push = Math.max(1, Math.hypot(input.aimX, input.aimZ));
      at.x += (input.aimX / push) * THROW.markerSpeed * dt; at.z += (input.aimZ / push) * THROW.markerSpeed * dt;
    }
    const d = Math.hypot(at.x, at.z), held = clamp(d, d > 0.01 ? 0.01 : 0, THROW.far) / (d || 1);
    at.x *= held; at.z *= held;
    if (!pulled || p.throwWait > 0) return;
    const spot = this.landing()!, far = Math.hypot(spot.x - p.x, spot.z - p.z);
    p.throwables[p.throwable]--;
    p.throwWait = THROW.cooldown;
    p.throwHeld = true;
    this.thrown.push({ id: this.nextId++, kind: p.throwable, x0: p.x, z0: p.z, x1: spot.x, z1: spot.z, age: 0, flight: THROW.flight + THROW.flightPerMetre * far });
    this.events.push({ type: 'thrown', kind: p.throwable });
    if (p.throwables[p.throwable] === 0) this.nextThrowable();
  }

  /** Picks the next kind that is not used up, if there is one. */
  private nextThrowable(): void {
    const p = this.player, at = THROWABLE_ORDER.indexOf(p.throwable), next = [1, 2].map((n) => THROWABLE_ORDER[(at + n) % THROWABLE_ORDER.length]).find((id) => p.throwables[id] > 0);
    if (next) { p.throwable = next; this.events.push({ type: 'swapThrowable', kind: next }); }
  }

  /** Where a throw would land now: short of any building in the way, and beside anything solid. Null when none is being aimed. */
  landing(): { x: number; z: number } | null {
    const p = this.player;
    if (!p.aiming) return null;
    const d = Math.hypot(p.aiming.x, p.aiming.z), dx = d > 0.01 ? p.aiming.x / d : Math.sin(p.heading), dz = d > 0.01 ? p.aiming.z / d : Math.cos(p.heading), wanted = Math.max(THROW.near, d);
    const far = Math.min(wanted, Math.max(0, raycast(this.walls, p.x, p.z, dx, dz, wanted + 0.3) - 0.3)), spot = { x: p.x + dx * far, z: p.z + dz * far };
    resolveCircle(this.colliders, spot, 0.15);
    return spot;
  }

  private updateThrown(dt: number): void {
    for (const t of this.thrown) t.age += dt;
    const landed = this.thrown.filter((t) => t.age >= t.flight);
    if (!landed.length) return;
    this.thrown = this.thrown.filter((t) => t.age < t.flight);
    for (const t of landed) this.goOff(t.kind, t.x1, t.z1);
  }

  private goOff(kind: ThrowableId, x: number, z: number): void {
    const def: ThrowableDef = THROWABLES[kind];
    this.events.push({ type: 'blast', kind, x, z, radius: def.radius });
    if (def.ground) this.patches.push({ id: this.nextId++, kind, x, z, age: 0 });
    this.source = 'throwable';
    this.blast(x, z, { ...def, own: THROW.own }, this.progression.stats.damage);
    this.source = null;
  }

  /** Hurts everything a blast reaches. `own` is the player's share, and `power` scales the rest. */
  private blast(x: number, z: number, def: Pick<ThrowableDef, 'damage' | 'elemental' | 'radius' | 'knockback'> & { own: number; buildup?: number }, power: number): void {
    const p = this.player, at = { x, z }, { damage, elemental = {}, radius } = def;
    // Physical force fades toward the edge. Fire and cold fill the whole blast.
    const force = (o: { x: number; z: number }, r: number) => 1 - (1 - THROW.edge) * clamp((Math.hypot(o.x - x, o.z - z) - r) / radius, 0, 1);
    if (this.inBlast(at, p, radius + PLAYER.radius)) this.damagePlayer(damage * force(p, PLAYER.radius) * def.own, scaleElemental(elemental, def.own));
    // Walk a copy, because a kill can set off another blast.
    for (const o of [...this.zombies]) {
      const r = ZOMBIES[o.kind].radius, near = nearest(o, at);
      this.blasting = true;
      if (this.inBlast(at, near, radius + r)) this.damageZombie(o, damage * force(near, r) * power, headingOf(o.x - x, o.z - z), def.knockback * force(near, r), null, scaleElemental(elemental, power), power, def.buildup);
      const cart = o.health > 0 && cartOf(o), far = cart ? distanceTo(cart, x, z) : Infinity;
      if (far < radius) this.hurtCart(o, (damage * (1 - (1 - THROW.edge) * clamp(far / radius, 0, 1)) + elementalDamage(elemental)) * power);
      if (o.kind === 'riot' && damage > 0 && this.inBlast(at, near, radius + r)) o.open = SHIELD.blasted;
    }
    this.blasting = false;
    if (damage > 0) for (const o of this.objects.filter((o) => nesting(o.prop))) { const far = distanceTo(o.shape, x, z); if (far < radius) this.harmObject(o, {}, 0, damage * power * (1 - (1 - THROW.edge) * clamp(far / radius, 0, 1))); }
    if (def.elemental) for (const o of [...this.objects]) if (distanceTo(o.shape, x, z) < radius) this.harmObject(o, scaleElemental(elemental, power), power);
    if (damage > 0) this.setOff(x, z, radius, damage * power);
    this.fair?.blasted(x, z, radius);
    this.zoo?.blasted(x, z, radius);
    this.docks?.blasted(x, z, radius, damage * power);
    for (const b of [...this.balloons]) if (Math.hypot(b.x - x, b.z - z) < radius) shootBalloons(this, b.x, b.z, 1, 0, 0.1);
    for (const o of this.zombies) if (o.state === 'idle' && Math.hypot(o.x - x, o.z - z) < THROW.noise) this.alert(o);
  }

  /** Patches of one kind that overlap work no harder than one. */
  private updatePatches(dt: number): void {
    for (const o of this.patches) o.age += dt;
    this.patches = this.patches.filter((o) => patchRadius(o) > 0);
    if (!this.patches.length || (this.groundTimer -= dt) > 0) return;
    this.groundTimer = GROUND_TICK;
    const p = this.player, power = this.progression.stats.damage;
    for (const kind of GROUNDS) {
      const g = groundOf(kind), mine = this.patches.filter((o) => o.kind === kind);
      if (!g || !mine.length) continue;
      const covers = (at: { x: number; z: number }) => mine.some((o) => this.inBlast(o, at, patchRadius(o)));
      if (g.hurtsPlayer && covers(p)) this.damagePlayer(0, g.elemental, true);
      this.source = kind in THROWABLES ? 'throwable' : null;
      this.blasting = true;
      for (const z of [...this.zombies]) if (parts(z).some(covers)) this.damageZombie(z, 0, z.heading, 0, null, scaleElemental(g.elemental, power), power, g.buildup);
      this.source = null;
      this.blasting = false;
      for (const o of [...this.objects]) if (mine.some((m) => distanceTo(o.shape, m.x, m.z) < patchRadius(m))) this.harmObject(o, scaleElemental(g.elemental, power), power);
    }
  }

  private updateWeapon(input: PlayerInput, dt: number): void {
    const p = this.player;
    // How long ago within this step the next round was due.
    const late = p.cooldown > 0 ? Math.max(0, dt - p.cooldown) : 0;
    p.cooldown = Math.max(0, p.cooldown - dt);
    const pulled = input.fire && !p.triggerHeld;
    p.triggerHeld = input.fire;

    if (input.selectWeapon) {
      const at = p.weapons.findIndex((w) => w.id === input.selectWeapon);
      if (at >= 0 && at !== p.current && !hasRounds(p.weapons[at])) this.events.push({ type: 'empty' });
      else this.switchTo(at);
    } else if (input.cycleWeapon) {
      this.switchTo(this.nextLoaded(p.current, Math.sign(input.cycleWeapon)));
    }
    const { spinUp = 0 }: WeaponDef = WEAPONS[this.weapon.id], turning = input.fire && p.reloading === 0 && this.weapon.mag > 0;
    p.spin = spinUp ? clamp(p.spin + (turning ? dt / spinUp : -dt / SPIN_DOWN), 0, 1) : 0;

    if (p.reloading > 0) {
      const w = this.weapon, { shells }: WeaponDef = WEAPONS[w.id];
      p.wantsShot = input.fire && (p.wantsShot || pulled);
      p.reloading = Math.max(0, p.reloading - dt);
      if (p.reloading === 0) {
        const space = this.magCapacity(w.id) - w.mag, take = Math.min(shells ? 1 : space, space, w.reserve);
        w.mag += take; w.reserve -= take;
        if (shells && take < space && w.reserve > 0) p.reloading = p.reloadTotal;
        else this.events.push({ type: 'reloaded', weapon: w.id });
      }
      if (!shells || !p.wantsShot || w.mag === 0) return;
      p.reloading = 0;
    }
    if (input.reload || (this.weapon.mag === 0 && p.cooldown === 0)) this.startReload(input.fire);
    if (input.fire && p.reloading === 0 && p.cooldown === 0 && this.weapon.mag > 0 && (!spinUp || p.spin === 1)) this.fire(input.aimAssist, late);
    if ((WEAPONS[this.weapon.id] as WeaponDef).discard && !hasRounds(this.weapon)) this.discard();
  }

  /** The next gun in line that has anything to fire. The one at `from` if there is no other. */
  private nextLoaded(from: number, step: number): number {
    const { weapons } = this.player, n = weapons.length;
    for (let i = 1; i < n; i++) { const at = (from + step * i + n * i) % n; if (hasRounds(weapons[at])) return at; }
    return from;
  }

  /** Throws the gun in hand away and draws another. */
  private discard(): void {
    const p = this.player, gone = this.weapon;
    this.events.push({ type: 'discard', weapon: gone.id });
    this.switchTo(this.nextLoaded(p.current, -1));
    const drawn = this.weapon;
    p.weapons = p.weapons.filter((w) => w !== gone);
    p.current = p.weapons.indexOf(drawn);
  }

  private startReload(triggerHeld: boolean): void {
    const p = this.player, w = this.weapon;
    if (w.mag >= this.magCapacity(w.id)) return;
    if (w.reserve <= 0) {
      if (w.mag === 0 && triggerHeld) {
        // Out of ammo: fall back to a weapon that can still shoot.
        this.events.push({ type: 'empty' });
        this.switchTo(p.weapons.findIndex((o) => o.reserve === Infinity));
        p.cooldown = 0.3;
      }
      return;
    }
    p.reloadTotal = p.reloading = WEAPONS[w.id].reloadTime / this.progression.stats.reloadSpeed;
    p.wantsShot = false;
    this.events.push({ type: 'reload', weapon: w.id });
    this.shove();
  }

  /** Shove: starting a reload pushes nearby zombies away. */
  private shove(): void {
    const p = this.player, push = this.progression.effect('reloadKnockback');
    if (!push) return;
    for (const z of this.zombies) {
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > push.radius) continue;
      const force = push.knockback * ZOMBIES[z.kind].pushability / d;
      z.kx += dx * force; z.kz += dz * force;
    }
    this.events.push({ type: 'shove', x: p.x, z: p.z, radius: push.radius });
  }

  private switchTo(index: number): void {
    const p = this.player;
    if (index < 0 || index === p.current) return;
    p.current = index;
    p.reloading = p.spin = 0;
    p.cooldown = Math.max(p.cooldown, 0.15);
    this.events.push({ type: 'switch', weapon: this.weapon.id });
  }

  private fire(assist: boolean, late: number): void {
    const p = this.player, w = this.weapon, xp = this.progression, { stats } = xp;
    const def: WeaponDef = WEAPONS[w.id];
    w.mag--;
    // A minigun fires nearly as often as the game steps, so rounding each gap up to a whole step would slow it down.
    p.cooldown = 1 / (def.fireRate * stats.fireRate) - (def.spinUp || def.flames || def.cuts ? late : 0);
    const crit = xp.effect('critical'), burn = xp.effect('burnOnHit'), chill = xp.effect('chillOnHit'), arc = xp.effect('arcOnHit'), last = xp.effect('lastShotDamage');
    // Chances roll once per trigger pull, not once per pellet.
    let power = stats.damage * (1 + (xp.effect('weaponDamage', w.id)?.bonus ?? 0));
    if (last && w.mag === 0) power *= 1 + last.bonus;
    if (crit && this.rng() < crit.chance) power *= crit.multiplier;
    const pellets = def.pellets + (xp.effect('extraPellets', w.id)?.count ?? 0);
    const shot: Shot = {
      weapon: w.id, damage: def.damage * power, elemental: scaleElemental(def.elemental ?? {}, power), pierce: def.pierce + stats.pierce, range: def.range,
      knockback: def.knockback / def.pellets ** 0.5, ignites: !!burn && this.rng() < burn.chance, chills: !!chill && this.rng() < chill.chance, arcs: !!arc && this.rng() < arc.chance, chilled: new Set(), power, flames: !!def.flames,
    };
    const aim = assist ? this.assistedHeading(def.range) : p.heading;
    const rays = [];
    if (def.cuts) rays.push(this.cut(aim, shot, def.cuts));
    else for (let i = 0; i < pellets; i++) {
      const heading = aim + rad(def.spread * stats.spread) * (this.rng() + this.rng() - 1);
      rays.push(this.shootRay(heading, shot));
    }
    this.events.push({ type: 'shot', weapon: w.id, x: p.x, z: p.z, heading: aim, rays });
    for (const z of this.zombies) {
      if (z.state === 'idle' && z.penned === undefined && z.kind !== 'python' && z.kind !== 'vulture' && Math.hypot(z.x - p.x, z.z - p.z) < def.noise) this.alert(z);
    }
  }

  /** The chainsaw: everybody in front of the player at once, as far as the bar goes. Shields and carts are no help against it. */
  private cut(heading: number, shot: Shot, { arc }: NonNullable<WeaponDef['cuts']>) {
    const p = this.player, xp = this.progression, dx = Math.sin(heading), dz = Math.cos(heading), { range } = shot, reach = range + PLAYER.radius;
    let { distance: length, surface } = firstHit(this.colliders, p.x, p.z, dx, dz, reach);
    const inArc = (x: number, z: number, r: number) => { const d = Math.hypot(x - p.x, z - p.z); return d - r < reach && (d < r + PLAYER.radius || Math.abs(angleDelta(heading, headingOf(x - p.x, z - p.z))) < rad(arc) + Math.atan2(r * 0.6, d)); };
    const got = this.gear?.shoot(p.x, p.z, dx, dz, length, shot.damage) ?? length;
    if (got < length) { length = got; surface = 'flesh'; }
    const hunter = xp.effect('damageVsZombie'), burn = xp.effect('burnOnHit'), slow = xp.effect('slowOnHit');
    let stoppedBy: ZombieId | null = null, least = length;
    for (const z of [...this.zombies]) {
      if (!reachable(z)) continue;
      const def: ZombieDef = ZOMBIES[z.kind], at = nearest(z, p), d = Math.hypot(at.x - p.x, at.z - p.z);
      if (!inArc(at.x, at.z, def.radius) || !this.inBlast(p, at, Infinity)) continue;
      const way = headingOf(at.x - p.x, at.z - p.z), power = hunter && [z.kind, def.like].includes(hunter.zombie) ? 1 + hunter.bonus : 1;
      if (slow) z.slowed = slow.seconds;
      if (def.radius > 0.52 || def.boss) this.sawing = 0.16;
      this.damageZombie(z, shot.damage * power, way, shot.knockback, shot.weapon, scaleElemental(shot.elemental, power), shot.power * power);
      if (burn && shot.ignites && z.health > 0) this.inflictZombie(z, 'fire', burn.damage / burn.seconds, burn.seconds);
      if (d - def.radius < least) { least = Math.max(0.2, d - def.radius); stoppedBy = z.kind; }
    }
    // Whatever goes off when shot is left alone, or the first barrel would be the end of the player.
    for (const o of [...this.objects]) if (!explosive(o.prop) && inArc(o.x, o.z, 0.9)) this.harmObject(o, shot.elemental, shot.power, nesting(o.prop) ? shot.damage : 0);
    return { heading, length: least, surface: stoppedBy ? null : surface, stoppedBy };
  }

  private shootRay(heading: number, shot: Shot) {
    const p = this.player, xp = this.progression, dx = Math.sin(heading), dz = Math.cos(heading), { pierce } = shot;
    let { distance: wall, surface } = firstHit(this.colliders, p.x, p.z, dx, dz, shot.range);
    const plates = this.gear;
    if (plates) {
      // Whoever stands in front of a lever stops the bullet first.
      const body = Math.min(...this.zombies.filter(reachable).map((z) => rayZombie(z, p.x, p.z, dx, dz, ZOMBIES[z.kind].radius + 0.08))), far = Math.min(wall, body), got = plates.shoot(p.x, p.z, dx, dz, far, shot.damage);
      if (got < far) { wall = got; surface = 'metal'; }
    }
    let hits = this.zombies
      .filter(reachable)
      .map((z) => ({ z, t: rayZombie(z, p.x, p.z, dx, dz, ZOMBIES[z.kind].radius + 0.08) }))
      .filter((h) => h.t < wall)
      .sort((a, b) => a.t - b.t)
      .slice(0, pierce + 1);
    // Nothing gets through a shield, or a cart. Fire goes round the one, and under the other.
    let gear: { z: Zombie; t: number; cart: boolean } | null = null;
    for (const z of this.zombies) {
      const cart = !shot.flames && z.health > 0 && cartOf(z), t = cart ? rayShape(cart, p.x, p.z, dx, dz) : !shot.flames && reachable(z) && shielded(z, heading) ? rayZombie(z, p.x, p.z, dx, dz, ZOMBIES[z.kind].radius + 0.08) : Infinity;
      if (t < Math.min(wall, gear?.t ?? Infinity)) gear = { z, t, cart: !!cart };
    }
    if (gear) hits = hits.filter((h) => h.t < gear!.t && (gear!.cart || h.z !== gear!.z));
    if (gear && hits.length <= pierce) {
      wall = gear.t; surface = 'metal';
      const x = p.x + dx * wall, z = p.z + dz * wall;
      if (gear.cart) { this.hurtCart(gear.z, shot.damage + elementalDamage(shot.elemental)); this.events.push({ type: 'cartHit', id: gear.z.id, x, z }); }
      else { this.events.push({ type: 'shieldHit', id: gear.z.id, x, y: 1.25, z, heading }); gear.z.kx += dx * shot.knockback * 0.15; gear.z.kz += dz * shot.knockback * 0.15; if (gear.z.state === 'idle') this.alert(gear.z); }
    }
    const hunter = xp.effect('damageVsZombie'), slow = xp.effect('slowOnHit'), burn = xp.effect('burnOnHit'), chill = xp.effect('chillOnHit');
    const ramp = xp.effect('pierceRamp', shot.weapon)?.bonus ?? 0;
    hits.forEach(({ z }, passed) => {
      if (slow) z.slowed = slow.seconds;
      const power = (1 + ramp * passed) * (hunter && [z.kind, (ZOMBIES[z.kind] as ZombieDef).like].includes(hunter.zombie) ? 1 + hunter.bonus : 1);
      this.damageZombie(z, shot.damage * power, heading, shot.knockback, shot.weapon, scaleElemental(shot.elemental, power), shot.power * power);
      if (burn && shot.ignites && z.health > 0) this.inflictZombie(z, 'fire', burn.damage / burn.seconds, burn.seconds);
      if (chill && shot.chills && z.health > 0 && !shot.chilled.has(z)) {
        const { affinity, tolerance }: ZombieDef = ZOMBIES[z.kind];
        shot.chilled.add(z);
        for (const id of buildUp(z.ailing, { ice: chill.buildup }, affinity, tolerance)) this.afflicted(z, id);
      }
      if (shot.arcs) { shot.arcs = false; this.arcFrom(z, shot.power); }
    });
    const stopped = hits.length > pierce, length = stopped ? hits[pierce].t : wall;
    if (this.balloons.length) shootBalloons(this, p.x, p.z, dx, dz, length);
    // Walk a copy, because a nest leaves the list once it is shot to pieces.
    for (const o of [...this.objects]) {
      const low = o.shape.low || (PROPS[o.prop] as PropDef).solid === false;
      if ((low && !shot.flames) || rayShape(o.shape, p.x, p.z, dx, dz) > length + 1e-6) continue;
      if (shocking(o.prop) || nesting(o.prop)) this.harmObject(o, shot.elemental, shot.power, shot.damage);
      else if (explosive(o.prop) && !shot.flames) o.fuse = 0;
      else this.harmObject(o, shot.elemental, shot.power);
    }
    return { heading, length, surface: stopped ? null : surface, stoppedBy: stopped ? hits[pierce].z.kind : null };
  }

  /** Live Wire: bolts jump from a zombie that was shot to those nearest to it. */
  private arcFrom(from: Zombie, power: number): void {
    const arc = this.progression.effect('arcOnHit');
    if (!arc) return;
    const away = (z: Zombie) => Math.hypot(z.x - from.x, z.z - from.z);
    const near = this.zombies.filter((z) => z !== from && reachable(z) && (this.inBlast(from, z, arc.radius + ZOMBIES[z.kind].radius) || (from.kind === 'colossus' && z.kind === from.kind))); // Three heads are one body.
    for (const z of near.sort((a, b) => away(a) - away(b)).slice(0, arc.targets)) {
      this.events.push({ type: 'zapped', id: 0, x: from.x, z: from.z, victim: z.id, tx: z.x, tz: z.z });
      this.damageZombie(z, 0, headingOf(z.x - from.x, z.z - from.z), 0, null, { electric: arc.electric * power }, power);
    }
  }

  /** Bends the shot to the best visible zombie inside a narrow cone. */
  private assistedHeading(range: number): number {
    const p = this.player;
    let best = p.heading, bestOff = rad(PLAYER.stickAimAssistDegrees);
    for (const z of this.zombies) {
      const dx = z.x - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz);
      if (z.under || z.penned !== undefined || z.state === 'hold' || z.state === 'kneel' || d > range || d < 0.01) continue;
      const heading = headingOf(dx, dz), off = Math.abs(angleDelta(p.heading, heading));
      if (off < bestOff && raycast(this.colliders, p.x, p.z, dx / d, dz / d, d) >= d) {
        best = heading; bestOff = off;
      }
    }
    if (best !== p.heading) return best;
    // With no zombie to help with, a nest or a barrel will do, unless its blast would reach the player.
    for (const o of this.objects) {
      const bang = explosive(o.prop), dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (!(bang || nesting(o.prop)) || d > range || (bang && d < bang.radius + PLAYER.radius)) continue;
      const heading = headingOf(dx, dz), off = Math.abs(angleDelta(p.heading, heading));
      if (off < bestOff && raycast(this.colliders, p.x, p.z, dx / d, dz / d, d) >= d - PROPS[o.prop].size[0] / 2 - 0.01) {
        best = heading; bestOff = off;
      }
    }
    if (best === p.heading) for (const o of this.gear?.aims() ?? []) {
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), heading = headingOf(dx, dz), off = Math.abs(angleDelta(p.heading, heading));
      if (d < range && off < bestOff && raycast(this.colliders, p.x, p.z, dx / d, dz / d, d) >= d - 0.6 - o.deep) { best = heading; bestOff = off; }
    }
    return best;
  }

  /**
   * `lingering` is for ground that hurts, such as an acid puddle. It gives no safety afterwards, or standing in it would shield the player from bites.
   * Returns whether the hit landed on armor and the player lived through it.
   */
  damagePlayer(physical: number, elemental: Elemental = {}, lingering = false): boolean {
    const p = this.player;
    if (p.dead || p.roll || p.held || p.invulnerable > 0) return false;
    const thorny = this.hurtPlayer(physical, elemental, lingering);
    if (!p.dead) for (const id of buildUp(p.ailing, elemental, this.playerAffinity, PLAYER.tolerance / this.progression.stats.ailmentBuildup)) this.events.push({ type: 'afflicted', element: id, who: 'player', id: 0, x: p.x, z: p.z });
    return thorny;
  }

  private get playerAffinity(): Affinity {
    const { fireTaken, iceTaken, acidTaken, electricTaken } = this.progression.stats;
    return { fire: fireTaken, ice: iceTaken, acid: acidTaken, electric: electricTaken };
  }

  /** Ailments keep hurting in the moment of safety after a hit, but not in the longer one that Last Stand gives. */
  private ailPlayer(dt: number): void {
    const p = this.player, due = updateAilments(p.ailing, dt);
    for (const id of Object.keys(due) as ElementId[]) {
      if (!p.dead && p.invulnerable <= PLAYER.hurtInvulnerability) this.hurtPlayer(0, { [id]: due[id] }, true);
    }
  }

  private hurtPlayer(physical: number, elemental: Elemental, lingering: boolean): boolean {
    const p = this.player;
    const damage = (physical + elementalDamage(elemental, this.playerAffinity)) * this.progression.stats.damageTaken;
    if (damage <= 0) return false;
    const soaked = Math.min(p.armor, damage * PLAYER.armorAbsorb);
    p.armor -= soaked;
    p.health = Math.max(0, p.health - (damage - soaked));
    if (!lingering) p.invulnerable = PLAYER.hurtInvulnerability;
    this.events.push({ type: 'playerHurt', damage, slow: lingering ? (Object.keys(elemental)[0] as ElementId | undefined) ?? 'bites' : null });
    const rescue = p.health <= 0 && !p.lastStandUsed ? this.progression.effect('surviveDeath') : null;
    if (rescue) {
      p.lastStandUsed = true;
      p.health = Math.min(rescue.health, this.progression.stats.maxHealth);
      p.invulnerable = rescue.safeSeconds;
      this.events.push({ type: 'lastStand' });
    } else if (p.health <= 0) {
      p.dead = true;
      p.ailing = healthy();
      p.aiming = p.roll = p.felled = p.hugged = p.held = null;
      p.spin = 0;
      p.vx = p.vz = 0;
      this.events.push({ type: 'playerDied' });
    }
    return soaked > 0 && !p.dead;
  }

  /** A zombie's own blow. Armor with thorns hurts it back. */
  private strikePlayer(z: Zombie, damage = ZOMBIES[z.kind].damage): void {
    const p = this.player, def: ZombieDef = ZOMBIES[z.kind];
    if (!this.damagePlayer(damage * this.strength.damage, def.elemental)) return;
    const thorns = this.progression.effect('armorThorns');
    if (thorns) this.damageZombie(z, thorns.damage, headingOf(z.x - p.x, z.z - p.z), THORN_KNOCKBACK, null);
  }

  // ---- pickups

  giveWeapon(id: WeaponId): void {
    const p = this.player, def: WeaponDef = WEAPONS[id];
    const owned = p.weapons.find((w) => w.id === id);
    if (owned) {
      owned.reserve = Math.min(def.maxReserve, owned.reserve + def.startReserve);
      return;
    }
    p.weapons.push({ id, mag: this.magCapacity(id), reserve: def.startReserve });
    p.weapons.sort((a, b) => WEAPON_ORDER.indexOf(a.id) - WEAPON_ORDER.indexOf(b.id));
    p.current = p.weapons.findIndex((w) => w.id === id);
    p.reloading = p.spin = 0;
  }

  private collectPickups(): void {
    this.swapOwned();
    this.stock();
    const p = this.player, r = this.progression.stats.pickupRadius;
    this.pickups = this.pickups.filter((item) => {
      if (Math.hypot(item.x - p.x, item.z - p.z) > r) return true;
      const label = this.applyPickup(item.kind);
      if (label === null) return true;
      this.events.push({ type: 'pickup', kind: item.kind, label });
      return false;
    });
    this.swapOwned();
    this.stock();
  }

  /** Returns the message to show, or null when the player has no use for it yet. */
  private applyPickup(kind: PickupKind): string | null {
    const p = this.player, stats = this.progression.stats;
    if ('weapon' in kind) {
      this.giveWeapon(kind.weapon);
      return WEAPONS[kind.weapon].name;
    }
    if ('throwable' in kind) {
      const id = kind.throwable, { perPickup, name } = THROWABLES[id], carry = THROWABLES[id].carry + stats.extraThrowables, had = p.throwables[id];
      if (had >= carry) return null;
      // Something to throw is better than nothing.
      if (p.throwables[p.throwable] === 0) p.throwable = id;
      p.throwables[id] = Math.min(carry, had + perPickup);
      return `+${p.throwables[id] - had} ${name}`;
    }
    if ('ammo' in kind) {
      if (kind.ammo === 'all') return this.addAmmo() ? 'Ammo for all guns' : null;
      const { rounds } = WEAPONS[kind.ammo], had = this.reserveOf(kind.ammo);
      return this.addAmmo(kind.ammo) ? `+${this.reserveOf(kind.ammo) - had} ${rounds}` : null;
    }
    if (kind.item === 'medkit') {
      if (p.health >= stats.maxHealth) return null;
      const gain = this.heal(ITEMS.medkit.heal + (this.progression.effect('medkitBonus')?.heal ?? 0));
      return `+${Math.round(gain)} health`;
    }
    if (p.armor >= stats.maxArmor) return null;
    p.armor = Math.min(stats.maxArmor, p.armor + ITEMS.armor.armor);
    return ITEMS.armor.name;
  }

  private reserveOf(id: WeaponId): number { return this.player.weapons.find((w) => w.id === id)?.reserve ?? 0; }

  /** One box of ammo for one gun, or for each that takes any. Returns false when there was no room for it. */
  private addAmmo(only?: WeaponId): boolean {
    let filled = false;
    for (const w of this.fed) {
      if (only && w.id !== only) continue;
      const def: WeaponDef = WEAPONS[w.id];
      if (w.reserve >= def.maxReserve) continue;
      w.reserve = Math.min(def.maxReserve, w.reserve + def.ammoPerBox);
      filled = true;
    }
    return filled;
  }

  // ---- zombies

  alert(z: Zombie): void {
    z.state = 'chase';
    // Only the water gives away one that hides in it.
    if (z.under) { z.timer = 2.5; return; }
    this.events.push({ type: 'zombieAlert', id: z.id, x: z.x, z: z.z });
  }

  /**
   * The one place where a zombie's resistances and weaknesses count. `physical` damage ignores them, and `elemental` comes on top.
   * `power` scales an ailment this brings on. At 0 nothing builds up, which is for the damage of an ailment itself.
   * The damage counts `buildup` times toward its ailment.
   * `weapon` is the gun that did it, or null for fire and explosions.
   */
  damageZombie(z: Zombie, physical: number, heading: number, knockback: number, weapon: WeaponId | null, elemental: Elemental = {}, power = 1, buildup = 1): void {
    if (!reachable(z)) return;
    const def: ZombieDef = ZOMBIES[z.kind];
    // What a boss runs over on its way in does not wear it down before the fight.
    if (def.boss && this.blasting && !this.source && this.foe?.phase !== 'fight') return;
    if (def.soaks && weapon && !(WEAPONS[weapon] as WeaponDef).flames) physical *= def.soaks;
    let damage = physical + elementalDamage(elemental, def.affinity);
    // What burns or freezes him gets to the man up there, and so does the harm an ailment does.
    if (power > 0 && chopsWood(this, z, damage, heading)) { for (const id of buildUp(z.ailing, scaleElemental(elemental, buildup), def.affinity, def.tolerance, power)) this.afflicted(z, id); this.events.push({ type: 'zombieHit', id: z.id, kind: z.kind, x: z.x, z: z.z, heading, damage, bullet: false }); return; }
    if (def.boss) {
      damage *= this.bossCards.power({ id: z.id, health: z.health, full: z.fullHealth }, weapon ? 'gun' : power > 0 && this.source ? this.source : 'other');
      buildup *= this.bossCards.buildup();
      if (this.anchor && z === this.anchor.zombie) damage *= this.anchor.takes;
      if (this.ringmaster) damage *= this.ringmaster.takes(z);
      if (this.bear) damage = this.bear.takes(damage, elemental.fire ? damage * (elementalDamage({ fire: elemental.fire }, def.affinity) / Math.max(0.01, physical + elementalDamage(elemental, def.affinity))) : 0);
      if (this.captain) damage = this.captain.takes(damage);
      if (z.kind !== 'rattail' && z.kind !== 'newsgear' && z.kind !== 'ringgear') this.spoils(Math.min(damage, z.health));
    }
    if (this.zoo && z.kind === 'lion') {
      this.events.push({ type: 'zombieHit', id: z.id, kind: z.kind, x: z.x, z: z.z, heading, damage, bullet: weapon !== null && !(WEAPONS[weapon] as WeaponDef).flames });
      if (this.zoo.hurtLion(z, damage)) return;
    }
    if (z.kind === 'rhino' && z.state === 'stunned') damage *= RHINO.dazed;
    z.health -= damage;
    this.ratking?.hurt(z, damage);
    this.anchor?.guard(z);
    this.ringmaster?.guard(z);
    this.bear?.guard(z);
    this.captain?.guard(z);
    if (this.ratking && elemental.electric && power > 0 && !this.conducting && this.depthAt(z.x, z.z) > 0.05) this.conduct(z, elemental.electric * CURRENT.spreads, elemental.electric * CURRENT.spreads * 0.5, z);
    z.kx += Math.sin(heading) * knockback * def.pushability;
    z.kz += Math.cos(heading) * knockback * def.pushability;
    if (z.state === 'idle') this.alert(z);
    this.events.push({ type: 'zombieHit', id: z.id, kind: z.kind, x: z.x, z: z.z, heading, damage, bullet: weapon !== null && !(WEAPONS[weapon] as WeaponDef).flames });
    if (z.health <= 0 && def.kneels) { this.kneel(z, def, def.kneels, heading); return; }
    if (z.health > 0) {
      if (power > 0) for (const id of buildUp(z.ailing, scaleElemental(elemental, buildup), def.affinity, def.tolerance, power)) this.afflicted(z, id);
      if (z.riding && z.health <= z.fullHealth * COURIER.falls) this.unseat(z);
      return;
    }

    this.zombies = this.zombies.filter((o) => o !== z);
    if (z.kind === 'rattail') { this.ratking?.cut(); return; }
    if (z.kind === 'newsgear') { this.anchor?.wreck(z); return; }
    if (z.kind === 'ringgear') { this.ringmaster?.wreck(z); return; }
    if (z.kind === 'elephant') { this.ringmaster?.dismount(); return; }
    this.kills++;
    if (this.wave) this.wave.quiet = 0;
    if (def.boss) { this.behead(z, Math.round(def.xp * this.progression.stats.xpGain), weapon); return; }
    const xp = Math.round(def.xp * this.progression.stats.xpGain), ice = z.ailing.active.ice ? this.progression.effect('shatterFrozen') : null;
    this.events.push({ type: 'zombieDied', id: z.id, kind: z.kind, x: z.x, z: z.z, heading, push: Math.hypot(z.kx, z.kz), xp, shatters: ice?.radius ?? 0 });
    if (this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
    const luck = 1 + (this.progression.effect('dropChance')?.bonus ?? 0);
    for (const drop of def.dropsNothing ? [] : DROPS) {
      if (this.rng() < drop.chance * luck) {
        // In front of whoever stays sitting where it died.
        const out = def.gut ? def.radius + 0.7 : 0, to = headingOf(this.player.x - z.x, this.player.z - z.z);
        this.addPickup(drop.kind, z.x + Math.sin(to) * out, z.z + Math.cos(to) * out, DROP_LIFETIME);
        break;
      }
    }
    if (def.bursts) this.burst(z, def.bursts);
    if (z.cart !== undefined) this.leaveCart(z);
    if (z.bunch) this.burst(z, BALLOONS.all);
    if (z.kind === 'clowncar') { this.events.push({ type: 'clownCar', id: z.id, beat: 'blows', x: z.x, z: z.z }); this.blast(z.x, z.z, CLOWNCAR.blast, 1); }
    // Walk a copy, because a frozen neighbour that dies of this shatters too.
    if (ice) for (const o of [...this.zombies]) {
      if (this.inBlast(z, o, ice.radius + ZOMBIES[o.kind].radius)) this.damageZombie(o, ice.damage, headingOf(o.x - z.x, o.z - z.z), 3, null, { ice: ice.ice });
    }
    this.afterKill(z, weapon);
  }

  /** Brings down one that cannot be killed. Whatever ailed it is over. */
  private kneel(z: Zombie, def: ZombieDef, { seconds, rises }: NonNullable<ZombieDef['kneels']>, heading: number): void {
    const xp = z.humbled ? 0 : Math.round(def.xp * this.progression.stats.xpGain);
    z.health = z.fullHealth * 0.001; z.state = 'kneel'; z.timer = seconds + rises; z.ailing = healthy(); z.slowed = 0; z.charging = false; z.humbled = true;
    this.events.push({ type: 'zombieKneels', id: z.id, x: z.x, z: z.z, heading, xp });
    if (xp && this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
  }

  /** Points for something other than a kill. */
  reward(points: number): void {
    const xp = Math.round(points * this.progression.stats.xpGain);
    if (this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
  }

  private behead(z: Zombie, xp: number, weapon: WeaponId | null): void {
    this.calm = -BOSS.stunned;
    this.boss?.behead(z, xp);
    this.hauler?.fall(xp);
    this.attendant?.fall(xp);
    this.pumper?.fall(xp);
    this.anchor?.fall(xp);
    this.ringmaster?.fall(xp);
    this.bear?.fall(xp);
    this.captain?.fall(xp);
    if (this.ratking) { this.ratking.fall(xp); this.dropAll(z.x, z.z); }
    if (this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
    this.afterKill(z, weapon);
  }

  /** Every quarter of a boss that comes off is worth something with the right card. */
  private spoils(amount: number): void {
    const { foe } = this;
    if (!foe) return;
    const quarters = this.bossCards.hurt(amount, foe.health), spoils = this.progression.effect('bossSpoils');
    if (spoils) for (let i = 0; i < quarters; i++) { this.heal(spoils.heal); for (let n = 0; n < spoils.ammoBoxes; n++) this.addAmmo(); }
  }

  /** Takes a zombie apart, hurts whoever is near and leaves what was inside. */
  private burst(z: Zombie, { radius, zombieDamage, zombieElemental, knockback, acid, brood }: Burst): void {
    const p = this.player, def: ZombieDef = ZOMBIES[z.kind];
    z.health = 0;
    this.zombies = this.zombies.filter((o) => o !== z);
    if (acid) this.puddles.push({ id: this.nextId++, x: z.x, z: z.z, age: 0 });
    this.events.push({ type: 'burst', id: z.id, kind: z.kind, x: z.x, z: z.z, radius });
    if (this.inBlast(z, p, radius + PLAYER.radius)) this.damagePlayer(def.damage * this.strength.damage, def.elemental);
    // Walk a copy, because one burst can set off the next.
    for (const o of [...this.zombies]) {
      if (this.inBlast(z, o, radius)) this.damageZombie(o, zombieDamage, headingOf(o.x - z.x, o.z - z.z), knockback, null, zombieElemental);
    }
    if (zombieElemental) for (const o of [...this.objects]) if (distanceTo(o.shape, z.x, z.z) < radius) this.harmObject(o, zombieElemental);
    // Last, so the blast spares them.
    if (brood) this.throwBrood(z, brood.kind, brood.count);
  }

  /** Flings small zombies out on all sides. They land and give chase. */
  private throwBrood(from: Zombie, kind: ZombieId, count: number): void {
    const room = BROOD.maxCrawlers - this.zombies.filter((o) => o.kind === kind).length, n = Math.min(count, room), first = this.rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = first + ((i + (this.rng() - 0.5) * 0.7) / n) * Math.PI * 2, speed = (BROOD.near + this.rng() * (BROOD.far - BROOD.near)) / BROOD.flight;
      const o = this.addZombie(kind, from.x + Math.sin(a) * 0.3, from.z + Math.cos(a) * 0.3, 'thrown');
      o.heading = a; o.timer = BROOD.flight;
      o.kx = Math.sin(a) * speed; o.kz = Math.cos(a) * speed;
    }
  }

  /** Whether a blast at `from` reaches `to` with no wall in the way. */
  inBlast(from: { x: number; z: number }, to: { x: number; z: number }, radius: number, cover = this.cover): boolean {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 0.01;
    return d <= radius && raycast(cover, from.x, from.z, dx / d, dz / d, d) >= d;
  }

  private updatePuddles(dt: number): void {
    const p = this.player;
    for (const o of this.puddles) o.age += dt;
    this.puddles = this.puddles.filter((o) => { const { lasts, evaporates } = puddleKind(o); return o.age < lasts + evaporates; });
    p.acid = Math.max(0, p.acid - dt);
    // Overlapping puddles hurt no more than one. After another hit the acid waits until the player can be hurt again.
    if (p.dead || p.roll || p.acid > 0 || p.invulnerable > 0) return;
    const pool = this.puddles.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < puddleRadius(o));
    if (!pool) return;
    p.acid = PUDDLE.interval;
    this.damagePlayer(0, { acid: puddleKind(pool).damage * (pool.boss || pool.trail ? this.bossCards.taken() : 1) }, true);
  }

  /** Upgrades that react to a kill. */
  private afterKill(z: Zombie, weapon: WeaponId | null): void {
    const p = this.player, xp = this.progression;
    if (!p.dead) this.heal(xp.effect('healOnKill')?.heal ?? 0);
    const rounds = xp.effect('roundsOnKill', weapon);
    const gun = p.weapons.find((w) => w.id === weapon);
    if (rounds && gun) {
      const moved = Math.max(0, Math.min(rounds.rounds, this.magCapacity(gun.id) - gun.mag, gun.reserve));
      gun.mag += moved; gun.reserve -= moved;
    }
    const blast = xp.effect('explodeOnDeath');
    if (blast && this.rng() < blast.chance) {
      this.events.push({ type: 'explosion', x: z.x, z: z.z, radius: blast.radius });
      this.setOff(z.x, z.z, blast.radius, blast.damage);
      // Walk a copy, because each kill in here can set off another blast.
      for (const o of [...this.zombies]) {
        if (this.inBlast(z, o, blast.radius)) this.damageZombie(o, blast.damage, headingOf(o.x - z.x, o.z - z.z), 5, null);
      }
    }
  }

  private afflicted(z: Zombie, id: ElementId): void {
    this.events.push({ type: 'afflicted', element: id, who: 'zombie', id: z.id, x: z.x, z: z.z });
    if (z.riding && (id === 'ice' || id === 'electric')) { this.unseat(z, id); return; }
    if (id !== 'electric') return;
    // The current breaks off a blow, and stops a leap or a charge where it is. A body about to burst still will.
    const def: ZombieDef = ZOMBIES[z.kind];
    if (z.state === 'leap' || z.state === 'charge') { z.state = 'recover'; z.timer = def.recover; }
    else if ((z.state === 'windup' && !def.bursts) || z.state === 'hug') z.state = 'chase';
  }

  /** Brings on an ailment at once, without any buildup. */
  private inflictZombie(z: Zombie, id: ElementId, perSecond: number, seconds: number): void {
    if ((ZOMBIES[z.kind] as ZombieDef).affinity?.[id] === 0 || z.state === 'kneel') return;
    if (inflict(z.ailing, id, perSecond, seconds)) this.afflicted(z, id);
  }

  private ailZombies(dt: number): void {
    for (const z of [...this.zombies]) {
      if (z.health <= 0) continue;
      const due = updateAilments(z.ailing, dt);
      for (const id of Object.keys(due) as ElementId[]) {
        if (id === 'fire') this.events.push({ type: 'burn', x: z.x, z: z.z });
        this.damageZombie(z, 0, z.heading, 0, null, { [id]: due[id] }, 0);
      }
    }
  }

  // ---- objects

  /** The force of a blast sets off every barrel it reaches, one after another. A power unit takes `damage` instead. */
  private setOff(x: number, z: number, radius: number, damage: number): void {
    for (const o of this.objects) {
      if (!explosive(o.prop) || o.fuse !== undefined || !this.inBlast({ x, z }, o, radius + PROPS[o.prop].size[0] / 2)) continue;
      if (shocking(o.prop)) this.harmObject(o, {}, 0, damage * (1 - (1 - THROW.edge) * clamp(distanceTo(o.shape, x, z) / radius, 0, 1)));
      if (!shocking(o.prop) || o.fuse === 0) o.fuse = CHAIN.least + this.rng() * CHAIN.most;
    }
  }

  private detonate(o: StreetObject): void {
    const def = explosive(o.prop)!, prop = o.prop as ExplosiveId, { x, z } = o;
    this.objects.splice(this.objects.indexOf(o), 1);
    // A power unit leaves a stump that stops bodies, but not bullets.
    if (shocking(o.prop)) o.shape.low = true;
    else { this.colliders.splice(this.colliders.indexOf(o.shape), 1); if (!o.loose) this.nav.open(o.shape, this.colliders); }
    this.events.push({ type: 'detonated', id: o.id, prop, x, z, radius: def.radius });
    if (def.ground) this.patches.push({ id: this.nextId++, kind: prop, x, z, age: 0 });
    // What a boss throws counts as his doing.
    this.blast(x, z, prop === 'gascan' ? { ...def, own: def.own * this.bossCards.taken() } : def, 1);
  }

  /** `physical` damage only counts for a power unit or a nest. */
  private harmObject(o: StreetObject, elemental: Elemental, power = 1, physical = 0): void {
    if (o.health <= 0) return;
    const was = live(o);
    o.health -= physical + elementalDamage(elemental, o.harm.affinity);
    // Those of the chamber mend by themselves, so they never blow up.
    if (o.wired) { o.health = Math.max(1, o.health); if (!was && live(o)) this.pulses.push({ x: o.x, z: o.z, left: CURRENT.pulses, wait: 0.1 }); }
    if (!was && live(o)) this.events.push({ type: 'shorted', id: o.id, x: o.x, z: o.z });
    if (o.health <= 0 && explosive(o.prop)) {
      o.fuse ??= 0;
    } else if (o.health <= 0 && nesting(o.prop)) {
      this.tearDown(o, nesting(o.prop)!);
    } else if (o.health <= 0) {
      o.health = 0;
      o.ailing = healthy();
      this.events.push({ type: 'ruined', id: o.id, x: o.x, z: o.z });
    } else if (power > 0) {
      for (const id of buildUp(o.ailing, elemental, o.harm.affinity, o.harm.tolerance, power, OBJECT_AILMENTS_LAST)) this.events.push({ type: 'afflicted', element: id, who: 'object', id: o.id, x: o.x, z: o.z });
    }
  }

  /** A nest falls to pieces and leaves nothing to bump into. Those already out of it live on. */
  private tearDown(o: StreetObject, nest: Nests): void {
    this.clearObject(o);
    this.nav.open(o.shape, this.colliders);
    const xp = Math.round(nest.xp * this.progression.stats.xpGain);
    this.events.push({ type: 'nestDestroyed', id: o.id, x: o.x, z: o.z, xp });
    if (this.progression.addXp(xp) > 0) this.events.push({ type: 'levelUp', level: this.progression.level });
  }

  /** While the player is near, a nest sends one swarm after another, up to as many as it may have about. */
  private hatch(o: StreetObject, { kind, near, first, every, most }: Nests, dt: number): void {
    const p = this.player;
    if (p.dead || Math.hypot(p.x - o.x, p.z - o.z) > near) return;
    o.charge ??= first;
    // Cold slows what lives in it, and frozen solid it sends nobody.
    if ((o.charge = Math.max(0, o.charge - dt * pace(o.ailing))) > 0) return;
    if (this.zombies.length >= DIRECTOR.maxAlive || this.zombies.filter((z) => z.nest === o.id).length >= most) return;
    o.charge = every;
    // Its hole is on the south side.
    const z = this.addZombie(kind, o.x, o.z + 1, 'thrown');
    z.nest = o.id; z.timer = HATCH.seconds; z.heading = 0; z.kz = HATCH.speed;
    this.events.push({ type: 'nestSpawns', id: o.id, x: z.x, z: z.z });
  }

  /** Bolts jump from a broken power unit to everybody near it. */
  private strike(o: StreetObject, dt: number): void {
    const { radius, every, elemental, own } = shocking(o.prop)!, p = this.player;
    if ((o.charge = (o.charge ?? 0) - dt) > 0) return;
    o.charge += every;
    // Those the current already runs through are left alone, or nobody would ever get away.
    const hit = (at: { x: number; z: number; ailing: Ailing }, r: number) => !at.ailing.active.electric && this.inBlast(o, at, radius + r);
    const bolt = (victim: number, at: { x: number; z: number }) => this.events.push({ type: 'zapped', id: o.id, x: o.x, z: o.z, victim, tx: at.x, tz: at.z });
    if (!p.dead && !p.roll && hit(p, PLAYER.radius)) { bolt(0, p); this.damagePlayer(0, scaleElemental(elemental, own), true); }
    for (const z of [...this.zombies]) {
      if (!reachable(z) || !hit(z, ZOMBIES[z.kind].radius)) continue;
      bolt(z.id, z);
      this.damageZombie(z, 0, z.heading, 0, null, elemental);
    }
  }

  private updateObjects(dt: number): void {
    const p = this.player;
    // Walk a copy, because the ones that go off leave the list.
    for (const o of [...this.objects]) {
      if (o.fuse !== undefined && (o.fuse -= dt) <= 0) { this.detonate(o); continue; }
      if (o.health <= 0) continue;
      if (live(o)) this.strike(o, dt);
      const nest = nesting(o.prop);
      if (nest) this.hatch(o, nest, dt);
      const due = updateAilments(o.ailing, dt);
      if (due.fire) {
        // Whoever stands right beside a burning thing heats up, and catches fire in the end.
        const near = (at: { x: number; z: number }, radius: number) => distanceTo(o.shape, at.x, at.z) < HEAT.reach + radius;
        if (near(p, PLAYER.radius)) this.damagePlayer(0, { fire: HEAT.damage }, true);
        for (const z of [...this.zombies]) if (near(z, ZOMBIES[z.kind].radius)) this.damageZombie(z, 0, z.heading, 0, null, { fire: HEAT.damage });
      }
      this.harmObject(o, due, 0);
    }
  }

  /** Share of its speed a zombie has left, in all that it does. */
  private paceOf(z: Zombie): number {
    const slow = this.bulletTime > 0 ? this.progression.effect('slowOnDodge')?.pace ?? 1 : 1;
    // One in the air falls as fast as ever, frozen or not.
    return slow * (z.state === 'thrown' ? 1 : pace(z.ailing));
  }

  private updateZombies(dt: number): void {
    const p = this.player;
    this.bulletTime = Math.max(0, this.bulletTime - dt);
    this.ailZombies(dt);
    for (const z of this.zombies) {
      if (z.health <= 0) continue; // Caught in a burst earlier in this loop.
      const def: ZombieDef = ZOMBIES[z.kind];
      const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz);
      const gap = this.gapTo(z);
      if (def.boss) { z.slowed = Math.max(0, z.slowed - dt); continue; } // It has a mind of its own, see boss.ts.
      // Ice slows all it does, blows included, until time stands still for it. Electricity stops it at once.
      const own = dt * this.paceOf(z);
      z.timer -= own;
      z.wait = Math.max(0, z.wait - own);
      z.slowed = Math.max(0, z.slowed - dt);

      if (z.state === 'thrown') {
        z.x += z.kx * own; z.z += z.kz * own;
        if (z.timer <= 0) { z.state = 'chase'; z.kx = z.kz = 0; }
        continue;
      }
      if (z.fall) { this.plummet(z, z.fall, dt); continue; }
      if (z.open) z.open = Math.max(0, z.open - own);
      if (z.cart !== undefined && z.cart <= 0) this.blowCart(z);
      if (z.health <= 0) continue;
      if (z.state === 'climb') {
        z.climb = Math.min(1, (z.climb ?? 0) + own / SWARM.climb[z.kind as keyof typeof SWARM.climb]);
        z.kx = z.kz = 0;
        if (z.climb === 1) { z.state = 'chase'; delete z.climb; }
        continue;
      }
      if (own === 0) {
        // Frozen solid, or stiff with current. Blows can still push it.
      } else if (z.state === 'rides') {
        continue; // Fair moves it.
      } else if (z.state !== 'idle' && isCarny(z) && runCarny(this, z, def, dx, dz, d, gap, own)) {
        // Done, by rules of its own.
      } else if (z.state !== 'idle' && isDocker(z) && runDocker(this, z, def, dx, dz, d, gap, own)) {
        // And for one of the docks.
      } else if (isBeast(z) && runBeast(this, z, def, dx, dz, d, gap, own)) {
        // The same for an animal of the zoo.
      } else if (def.gut && z.gut) {
        this.lash(z, def, def.gut, z.gut, d, gap);
      } else if (z.state === 'kneel') {
        // Its strength comes back while it is down there.
        const { seconds, rises } = def.kneels!, was = z.timer + own;
        z.health = z.fullHealth * clamp(1 - (z.timer - rises) / seconds, 0.001, 1);
        if (was > rises && z.timer <= rises) this.events.push({ type: 'zombieRises', id: z.id, x: z.x, z: z.z, heading: z.heading, xp: 0 });
        if (z.timer <= 0) { z.health = z.fullHealth; z.state = 'chase'; }
      } else if (z.state === 'down') {
        if (z.timer <= 0) { z.state = 'chase'; if (z.kind === 'jumper' && !z.crawls) z.kind = 'walker'; }
      } else if (z.state === 'crash') {
        // Slower and slower, until he lies still.
        const slide = ((2 * COURIER.slides) / COURIER.crash) * clamp(z.timer / COURIER.crash, 0, 1) * own;
        z.x += Math.sin(z.heading) * slide; z.z += Math.cos(z.heading) * slide;
        if (z.timer <= 0) { z.state = 'stunned'; z.timer = COURIER.stunned; }
      } else if (z.state === 'stunned') {
        if (z.timer <= 0) { z.state = 'chase'; z.riding = false; }
      } else if (z.state === 'hug') {
        this.hug(z, def, own);
      } else if (z.riding && z.state !== 'idle' && !p.dead) {
        this.ride(z, def, dx, dz, d, own);
      } else if (z.kind === 'vendor' && z.state === 'charge') {
        this.ram(z, def, own);
      } else if (def.bursts && z.state === 'windup') {
        // Past the point of no return, wherever the player goes.
        if (z.timer <= 0) { this.burst(z, def.bursts); continue; }
      } else if (def.lurks && z.under) {
        this.lurk(z, def, def.lurks, dx, dz, d, own);
      } else if (z.state === 'surface') {
        z.heading = turnToward(z.heading, headingOf(dx, dz), 2.5 * own);
        if (z.timer <= 0) z.state = 'chase';
      } else if (def.charges && z.state === 'charge') {
        this.runDown(z, def, def.charges, dx, dz, own);
      } else if (def.leaps && z.state === 'leap') {
        z.x += Math.sin(z.heading) * def.leaps.speed * own; z.z += Math.cos(z.heading) * def.leaps.speed * own;
        // It flies right over a player who rolls.
        const bites = !p.dead && !p.roll && this.gapTo(z) < 0.12;
        if (bites) this.strikePlayer(z);
        if (bites || z.timer <= 0) { z.state = 'recover'; z.timer = def.recover; }
      } else if (z.state === 'idle' || p.dead) {
        // Shuffle on the spot, turning now and then.
        if (z.timer <= 0) z.timer = 1.5 + this.rng() * 3;
        z.heading += Math.sin(z.timer * 2 + z.id) * 0.5 * own;
        if (z.state === 'idle' && !p.dead && d < def.senseRadius && this.nav.clearPath(z.x, z.z, p.x, p.z)) this.alert(z);
      } else if (def.swarms && z.state === 'chase') {
        // Not all of them are on one spot, so it is enough to stand among them.
        if (d > 0.25) this.chase(z, def, dx, dz, d, own);
        if (gap < -0.15 && z.wait <= 0 && !p.roll) { z.wait = def.swarms.every; this.damagePlayer(def.damage * this.strength.damage, def.elemental, true); }
      } else if (z.state === 'chase') {
        const off = Math.abs(angleDelta(z.heading, headingOf(dx, dz)));
        if (z.cart !== undefined && d < CART.ahead + CART.hz + CART.ram * CART.seconds && off < 0.4 && this.inBlast(z, p, Infinity, this.colliders)) {
          z.state = 'windup'; z.timer = def.windup;
          this.events.push({ type: 'zombieSwing', id: z.id });
        } else if (def.turn && gap < def.reach && off > 0.8) {
          // Behind him, or beside him: he has to turn first.
          z.heading = turnToward(z.heading, headingOf(dx, dz), def.turn * own);
        } else if (def.charges && this.mayCharge(z, def.charges, dx, dz, gap)) {
          z.state = 'windup';
          z.charging = true;
          z.timer = def.charges.windup;
          this.events.push({ type: 'zombieSwing', id: z.id });
        } else if (gap < def.reach && !def.charges && z.wait > 0) {
          // Up out of the water, but not ready to bite yet.
          z.heading = turnToward(z.heading, headingOf(dx, dz), 2.5 * own);
        } else if (gap < def.reach && (!(def.bursts || def.leaps) || this.inBlast(z, p, Infinity, this.colliders))) {
          z.state = 'windup';
          z.charging = false;
          z.timer = def.windup;
          this.events.push({ type: 'zombieSwing', id: z.id });
        } else {
          this.chase(z, def, dx, dz, d, own, def.charges && gap < def.charges.to ? def.charges.stalk : z.kind === 'mascot' && z.ailing.active.fire ? def.speed * HUG.burning : def.speed);
        }
      } else if (def.charges && z.state === 'windup' && z.charging) {
        z.heading = turnToward(z.heading, headingOf(dx, dz), 4 * own);
        if (z.timer <= 0) {
          z.state = 'charge';
          z.timer = (gap + def.charges.past) / def.charges.speed;
          this.events.push({ type: 'zombieCharge', id: z.id });
        }
      } else if (def.leaps && z.state === 'windup') {
        // Keeps its eyes on the player until it jumps, and cannot turn after that.
        z.heading = turnToward(z.heading, headingOf(dx, dz), 5 * own);
        if (z.timer <= 0) {
          z.state = 'leap';
          z.timer = def.leaps.seconds;
          this.events.push({ type: 'zombieLeap', id: z.id });
        }
      } else if (z.timer <= 0) {
        if (z.state === 'windup') {
          // Stepping back during the windup dodges the hit.
          const near = gap < def.reach + 0.25;
          z.state = 'recover';
          z.timer = def.recover;
          if (z.cart !== undefined) { z.state = 'charge'; z.timer = CART.seconds; }
          else if (z.kind === 'mascot') { if (near) this.grab(z); }
          else if (near) this.strikePlayer(z);
          if (z.kind === 'riot' && (!near || p.roll)) z.open = SHIELD.missed;
        } else {
          z.state = 'chase';
        }
      }

      z.x += z.kx * dt; z.z += z.kz * dt;
      const drag = Math.exp(-9 * dt);
      z.kx *= drag; z.kz *= drag;
    }
    this.separateZombies(dt);
    const { span } = this;
    for (const z of this.zombies) {
      if ((ZOMBIES[z.kind] as ZombieDef).boss || z.gut || z.state === 'rides' || z.state === 'thrown' || z.state === 'flee' || z.state === 'hold' || z.state === 'drop' || high(z)) continue;
      // The fight behind the gate starts once all in there are dead, so whoever cannot die stays out.
      const { den } = this.level;
      if (den && (ZOMBIES[z.kind] as ZombieDef).kneels && z.x > den.way.x - 1.4 && Math.hypot(z.x - den.x, z.z - den.z) < DEN.radius + 6) z.x = den.way.x - 1.4;
      // They will not follow onto the bridge. Something worse is out there.
      if (span && this.onSpan && z.x > span.x - 1.5 && z.x < span.x + 0.3) z.x = span.x - 1.5;
      // A long body is pushed about by its ends as well, all in one piece.
      const cart = cartOf(z);
      if (cart) { const { x, z: y } = cart; resolveCircle(this.solids(cart), cart, CART.hx); z.x += cart.x - x; z.z += cart.z - y; }
      for (const o of parts(z)) {
        const { x, z: y } = o;
        resolveCircle(this.solids(o), o, ZOMBIES[z.kind].radius);
        if (o !== z) { z.x += o.x - x; z.z += o.z - y; }
      }
    }
  }

  // ---- the dead of the city center

  /** What the player can still do on the ground, or in the arms of a mascot. */
  private held(input: PlayerInput, dt: number): PlayerInput {
    const p = this.player;
    if (p.felled) {
      p.felled.t += dt / COURIER.felled;
      if (p.felled.t >= 1) p.felled = null; else return NO_INPUT;
    }
    if (p.hugged) {
      const { id } = p.hugged;
      p.hugged.t += dt;
      if (!this.zombies.some((z) => z.id === id && z.state === 'hug')) p.hugged = null; else return { ...input, moveX: input.dodge ? input.moveX : 0, moveZ: input.dodge ? input.moveZ : 0, aimThrow: false };
    }
    if (p.held) return this.wriggle(p.held, input, dt);
    return input;
  }

  /** A python has got hold of the player. */
  coil(z: Zombie): void {
    const p = this.player;
    if (p.dead || p.held) return;
    this.letGo();
    p.held = { by: z.id, t: 0, shaken: 0, way: null };
    p.vx = p.vz = 0; p.aiming = null;
    this.events.push({ type: 'coils', id: z.id, x: p.x, z: p.z });
  }
  /** What a python that holds the player does to them. Nothing else can hurt them meanwhile. */
  squeeze(damage: number): void { if (!this.player.dead) this.hurtPlayer(damage * this.strength.damage, {}, true); }
  /** Every change of direction of the stick, and every press of the roll, loosens it. It gets tired by itself as well. */
  private wriggle(held: NonNullable<Player['held']>, input: PlayerInput, dt: number): PlayerInput {
    const p = this.player, by = this.zombies.find((z) => z.id === held.by && z.state === 'hold');
    held.t += dt;
    if (Math.hypot(input.moveX, input.moveZ) > 0.5) {
      const way = headingOf(input.moveX, input.moveZ);
      if (held.way === null || Math.abs(angleDelta(held.way, way)) > 1.2) { held.shaken += PYTHON.shake; held.way = way; }
    }
    if (input.dodge) held.shaken += PYTHON.shake * 1.5;
    if (by && held.shaken < 1 && held.t < PYTHON.holds) return { ...input, moveX: 0, moveZ: 0, dodge: false, aimThrow: false };
    p.held = null; p.invulnerable = Math.max(p.invulnerable, PYTHON.safe);
    if (by) {
      const way = p.heading;
      by.state = 'recover'; by.timer = ZOMBIES.python.recover; by.x = p.x + Math.sin(way) * 0.9; by.z = p.z + Math.cos(way) * 0.9; by.kx = Math.sin(way) * 9; by.kz = Math.cos(way) * 9;
      this.events.push({ type: 'shakenOff', id: by.id, x: by.x, z: by.z });
    }
    return input;
  }

  /** Whoever the player comes near enough to jumps off his building. */
  private jump(): void {
    const p = this.player, now = this.aloft.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.near);
    if (!now.length || this.zombies.length >= DIRECTOR.maxAlive) return;
    this.aloft = this.aloft.filter((o) => !now.includes(o));
    for (const { x, z } of now) {
      const o = this.addZombie('jumper', x, z);
      o.fall = { t: 0, seconds: FALL.seconds, high: FALL.high };
      this.events.push({ type: 'jumperFalls', id: o.id, x, z });
    }
  }

  /** Whoever the player comes near enough to climbs out of their box. */
  private unfold(): void {
    const p = this.player, now = this.boxed.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.near);
    if (!now.length || this.zombies.length >= DIRECTOR.maxAlive) return;
    this.boxed = this.boxed.filter((o) => !now.includes(o));
    for (const { x, z } of now) {
      const way = headingOf(p.x - x, p.z - z), o = this.addZombie('folded', x + Math.sin(way) * 0.9, z + Math.cos(way) * 0.9, 'surface');
      o.heading = way; o.timer = FOLDED.unfolds; o.folded = 1;
      this.events.push({ type: 'unfolds', id: o.id, x, z });
    }
  }

  /** Something throws a thing that flies straight. */
  throwFlat(o: Omit<Flying, 'id' | 'hit'>): void { this.flying.push({ ...o, id: this.nextId++, hit: [] }); }
  /** A blow that throws the player along `heading`. A roll goes under it. */
  knock(by: Zombie | null, damage: number, force: number, heading: number): void {
    const p = this.player;
    if (p.dead || p.roll || p.invulnerable > 0) return;
    if (by) this.strikePlayer(by, damage); else this.damagePlayer(damage);
    if (p.dead) return;
    p.vx = Math.sin(heading) * force; p.vz = Math.cos(heading) * force;
  }

  private plummet(z: Zombie, fall: NonNullable<Zombie['fall']>, dt: number): void {
    const p = this.player;
    z.kx = z.kz = 0;
    if ((fall.t += dt) < fall.seconds) return;
    delete z.fall;
    const roll = this.rng();
    z.crawls = roll < FALL.dies + FALL.crawls;
    z.state = 'down'; z.timer = FALL.down;
    this.events.push({ type: 'jumperLands', id: z.id, x: z.x, z: z.z, crawls: z.crawls });
    if (Math.hypot(p.x - z.x, p.z - z.z) < FALL.radius + PLAYER.radius) this.damagePlayer(FALL.damage * this.strength.damage);
    if (roll < FALL.dies) this.damageZombie(z, 1e6, z.heading, 0, null, {}, 0);
  }

  /** A courier: round the player at a distance, a ring of his bell, and straight at them. */
  private ride(z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, dt: number): void {
    const p = this.player, to = headingOf(dx, dz), clear = this.inBlast(z, p, Infinity, this.colliders) && this.nav.clearPath(z.x, z.z, p.x, p.z);
    const room = (heading: number) => this.colliders.reduce((least, c) => Math.min(least, rayShape(c, z.x, z.z, Math.sin(heading), Math.cos(heading))), Infinity);
    const go = (speed: number) => { z.x += Math.sin(z.heading) * speed * dt; z.z += Math.cos(z.heading) * speed * dt; };
    if (z.state === 'charge') {
      const sin = Math.sin(z.heading), cos = Math.cos(z.heading);
      if (dx * sin + dz * cos > 0) z.heading = turnToward(z.heading, to, COURIER.ridingTurn * dt);
      if (room(z.heading) < def.radius + COURIER.speed * dt) { this.unseat(z); return; }
      go(COURIER.speed);
      const hits = !p.roll && !p.felled && this.gapTo(z) < 0.15 && p.invulnerable <= 0;
      if (hits) this.fell(z);
      if (!hits && z.timer > 0) return;
      z.state = 'chase'; z.wait = COURIER.wait;
      return;
    }
    if (z.state === 'windup') {
      z.heading = turnToward(z.heading, to, 1.8 * dt);
      if (room(z.heading) > 1.5) go(COURIER.cruise * 0.8);
      if (z.timer > 0) return;
      z.state = 'charge';
      z.timer = (d + COURIER.past) / COURIER.speed;
      return;
    }
    z.state = 'chase';
    if (z.wait <= 0 && clear && d > COURIER.from * 0.5 && d < COURIER.to && Math.abs(angleDelta(z.heading, to)) < 0.4) {
      z.state = 'windup'; z.timer = COURIER.bell;
      this.events.push({ type: 'bell', id: z.id, x: z.x, z: z.z });
      return;
    }
    if (z.wait <= 0 && d < COURIER.from * 0.5) z.wait = COURIER.wait * 0.7;
    // Past the player he rides on, until there is room to turn round.
    let way = z.wait > 0 && d < COURIER.from + 3 ? z.heading : to;
    // Not through their body, though.
    if (d < 1.3) way = to + 2;
    const ahead = room(z.heading), tight = ahead < 3.2;
    if (!clear || (tight && way === z.heading)) { const step = this.nav.nextStep(z.x, z.z); if (step) way = headingOf(step.x - z.x, step.z - z.z); }
    const off = Math.abs(angleDelta(z.heading, way));
    z.heading = turnToward(z.heading, way, COURIER.turn * (tight || off > 1.2 ? 2.2 : 1) * dt);
    go(COURIER.cruise * z.pace * (off > 1.2 ? 0.35 : tight ? 0.5 : 1));
  }

  /** Off his bike: shot, or into something. On ice it slides away under him, and stiff with current he tips over with it. */
  private unseat(z: Zombie, by?: 'ice' | 'electric'): void {
    if (z.state === 'crash' || z.state === 'stunned') return;
    const { id, x, z: y, heading } = z;
    z.kx = z.kz = 0;
    if (by === 'electric') { z.state = 'stunned'; z.timer = COURIER.stunned; this.events.push({ type: 'bikeTips', id, x, z: y, heading }); return; }
    if (by === 'ice') this.events.push({ type: 'bikeSkid', id, x, z: y });
    z.state = 'crash'; z.timer = COURIER.crash;
    this.events.push({ type: 'bikeCrash', id, x, z: y, heading });
  }

  /** The player goes down under a bike. */
  private fell(z: Zombie): void {
    const p = this.player;
    this.letGo();
    this.strikePlayer(z, COURIER.damage);
    if (p.dead) return;
    p.vx = Math.sin(z.heading) * COURIER.throws; p.vz = Math.cos(z.heading) * COURIER.throws;
    p.felled = { t: 0, heading: z.heading };
    p.invulnerable = Math.max(p.invulnerable, COURIER.felled + COURIER.safe);
    p.aiming = null; p.reloading = p.spin = 0;
    this.events.push({ type: 'playerFelled', heading: z.heading });
  }

  private grab(z: Zombie): void {
    const p = this.player;
    if (p.dead || p.roll || p.hugged || p.felled || p.invulnerable > 0) return;
    z.state = 'hug'; z.timer = HUG.seconds; z.wait = 0;
    p.hugged = { id: z.id, t: 0 };
    p.vx = p.vz = 0; p.aiming = null;
    this.events.push({ type: 'hugs', id: z.id, x: z.x, z: z.z });
  }

  private hug(z: Zombie, def: ZombieDef, dt: number): void {
    const p = this.player;
    if (p.hugged?.id === z.id && z.timer > 0 && !p.dead) {
      z.heading = turnToward(z.heading, headingOf(p.x - z.x, p.z - z.z), 5 * dt);
      if (z.wait <= 0) { z.wait = HUG.every; this.damagePlayer(HUG.damage * this.strength.damage, {}, true); }
      return;
    }
    if (p.hugged?.id === z.id) p.hugged = null;
    z.state = 'recover'; z.timer = def.recover;
  }

  /** A roll gets the player out of anybody's arms. */
  private letGo(): void { this.player.hugged = null; }

  /** The vendor shoves his cart at the player. */
  private ram(z: Zombie, def: ZombieDef, dt: number): void {
    const p = this.player, sin = Math.sin(z.heading), cos = Math.cos(z.heading), cart = cartOf(z);
    if (!cart || z.timer <= 0) { z.state = 'recover'; z.timer = def.recover; return; }
    if (!this.colliders.some((c) => distanceTo(c, cart.x + sin * CART.hz, cart.z + cos * CART.hz) < 0.1)) { z.x += sin * CART.ram * dt; z.z += cos * CART.ram * dt; }
    if (p.dead || p.roll || p.invulnerable > 0 || distanceTo(cart, p.x, p.z) > PLAYER.radius + 0.15) return;
    this.strikePlayer(z);
    p.vx = sin * CART.knock; p.vz = cos * CART.knock;
    z.state = 'recover'; z.timer = def.recover;
  }

  private hurtCart(z: Zombie, damage: number): void {
    if (z.cart === undefined || z.cart <= 0) return;
    z.cart = Math.max(0, z.cart - damage / CART.health);
    if (z.state === 'idle') this.alert(z);
  }

  /** The tank goes up, and most vendors with it. */
  private blowCart(z: Zombie): void {
    const { x, z: y } = cartOf(z)!;
    delete z.cart;
    if (z.state === 'charge' || z.state === 'windup') { z.state = 'recover'; z.timer = 0.5; }
    this.events.push({ type: 'cartBlows', id: z.id, x, z: y, heading: z.heading, radius: CART.blast.radius });
    this.blast(x, y, CART.blast, 1);
  }

  /** Shot from behind his cart he leaves its tank standing there, as good as any other. */
  private leaveCart(z: Zombie): void {
    const at = { x: z.x + Math.sin(z.heading) * CART.ahead, z: z.z + Math.cos(z.heading) * CART.ahead }, { harm } = PROPS.propane;
    const shape: CircleCollider = { kind: 'circle', x: at.x, z: at.z, r: PROPS.propane.size[0] / 2, low: false, surface: 'metal' };
    this.colliders.push(shape);
    const tank: StreetObject = { id: this.nextId++, prop: 'propane', ...at, shape, harm, health: harm.health, ailing: healthy(), loose: true };
    if (z.cart! <= 0) tank.fuse = 0;
    this.objects.push(tank);
  }

  /** One that never gets up: its belly splits as the player comes close, and from then on its tentacles strike where they stand. */
  private lash(z: Zombie, def: ZombieDef, { opens, splitting, radius }: Gut, gut: NonNullable<Zombie['gut']>, d: number, gap: number): void {
    const p = this.player;
    if (z.state === 'windup') {
      if (z.timer > 0) return;
      z.state = 'recover';
      z.timer = def.recover;
      if (!gut.open) { gut.open = true; z.timer = 0.2; return; }
      this.events.push({ type: 'gutLash', id: z.id, x: gut.x, z: gut.z });
      if (!p.dead && Math.hypot(p.x - gut.x, p.z - gut.z) < radius + PLAYER.radius) this.strikePlayer(z);
      return;
    }
    if (z.state === 'recover' && z.timer > 0) return;
    if (z.state === 'recover') z.state = 'chase';
    if (p.dead || (gut.open ? gap > def.reach : d > opens) || !this.inBlast(z, p, Infinity, this.walls)) return;
    z.state = 'windup';
    z.timer = gut.open ? def.windup : splitting;
    gut.x = p.x; gut.z = p.z;
    this.events.push(gut.open ? { type: 'zombieSwing', id: z.id } : { type: 'gutOpens', id: z.id, x: z.x, z: z.z });
  }

  /** Metres between a zombie and the player, from the nearest part of its body. */
  private gapTo(z: Zombie): number {
    const p = this.player;
    return Math.min(...parts(z).map((o) => Math.hypot(p.x - o.x, p.z - o.z))) - ZOMBIES[z.kind].radius - PLAYER.radius;
  }

  /** Under water: still until it notices the player, then toward them through the water, and up in time for them to see it. */
  private lurk(z: Zombie, def: ZombieDef, { speed, surfaces, rise, guard, apart }: Lurk, dx: number, dz: number, d: number, dt: number): void {
    if (this.player.dead || d > def.senseRadius * 1.25) { z.state = 'idle'; return; }
    if (z.state === 'idle') { if (d < def.senseRadius) this.alert(z); return; }
    let blocked = true;
    // Someone who is already on top of it when it notices them is given some room first.
    const flees = d < surfaces * 0.75 && z.timer > 0;
    if (flees || d > surfaces) {
      const to = headingOf(dx, dz) + (flees ? Math.PI : 0);
      // Straight there if the water allows, or along the bank.
      for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
        if (this.wet(z.x + Math.sin(to + off) * 0.7, z.z + Math.cos(to + off) * 0.7) < AFLOAT) continue;
        z.heading = turnToward(z.heading, to + off, 5 * dt);
        const x = z.x + Math.sin(z.heading) * speed * z.pace * dt, y = z.z + Math.cos(z.heading) * speed * z.pace * dt;
        if (this.wet(x, y) >= AFLOAT) { z.x = x; z.z = y; }
        blocked = false;
        break;
      }
      // At the bank it waits for someone who is still far off.
      if (!blocked || d > surfaces + 3) return;
    }
    if (this.time - this.surfacedAt < apart) return;
    this.surfacedAt = this.time;
    z.under = false;
    z.state = 'surface';
    z.timer = rise;
    z.wait = guard;
    this.events.push({ type: 'surfaced', id: z.id, x: z.x, z: z.z });
  }

  private mayCharge(z: Zombie, { from, to }: Charge, dx: number, dz: number, gap: number): boolean {
    return z.wait <= 0 && gap >= from && gap <= to && -dz < SEEN_SOUTH && this.inBlast(z, this.player, Infinity, this.colliders) && this.nav.clearPath(z.x, z.z, z.x + dx, z.z + dz);
  }

  /** The run itself. It ends at the player, at something solid, or some way past. */
  private runDown(z: Zombie, def: ZombieDef, { speed, turn, damage, recover, stunned, wait }: Charge, dx: number, dz: number, dt: number): void {
    const p = this.player, sin = Math.sin(z.heading), cos = Math.cos(z.heading);
    // It cannot turn round for someone it has run past.
    if (dx * sin + dz * cos > 0) z.heading = turnToward(z.heading, headingOf(dx, dz), turn * dt);
    const [front] = parts(z), step = speed * dt;
    const crash = this.colliders.some((c) => rayShape(c, front.x, front.z, sin, cos) < def.radius + step);
    if (!crash) { z.x += sin * step; z.z += cos * step; }
    const hits = !p.dead && !p.roll && this.gapTo(z) < 0.12;
    if (hits) this.strikePlayer(z, damage);
    if (!hits && !crash && z.timer > 0) return;
    z.state = 'recover';
    z.timer = crash ? stunned : recover;
    z.wait = z.timer + wait;
  }

  /** How far the player is from anything solid in a direction. Even a fence counts. */
  private readonly sight = (dx: number, dz: number): number => this.colliders.reduce((d, c) => Math.min(d, rayShape(c, this.player.x, this.player.z, dx, dz)), Infinity);

  chase(z: Zombie, def: ZombieDef, dx: number, dz: number, d: number, dt: number, top = def.speed): void {
    let tx = dx, tz = dz;
    const bell: { x: number; z: number; near?: number } | null | undefined = this.gear?.lure(z);
    if (bell) { tx = bell.x - z.x; tz = bell.z - z.z; if (Math.hypot(tx, tz) < (bell.near ?? 1.6)) return; } else if (d > 1.5 && !this.nav.clearPath(z.x, z.z, this.player.x, this.player.z)) {
      const step = this.nav.nextStep(z.x, z.z);
      if (step) { tx = step.x - z.x; tz = step.z - z.z; }
    }
    let to = headingOf(tx, tz);
    // On fire he runs wherever his legs take him.
    if (z.kind === 'mascot' && z.ailing.active.fire) to += Math.sin(this.time * 5 + z.id) * 1.1;
    const off = Math.abs(angleDelta(z.heading, to));
    z.heading = turnToward(z.heading, to, (def.turn ?? 7) * dt);
    if (def.turn && off > 0.7) top *= 0.35;
    const slow = z.slowed > 0 ? this.progression.effect('slowOnHit')?.slow ?? 0 : 0;
    const speed = top * z.pace * (1 - slow);
    z.x += Math.sin(z.heading) * speed * dt;
    z.z += Math.cos(z.heading) * speed * dt;
  }

  /** Keeps bodies from overlapping each other and the player. */
  private separateZombies(dt: number): void {
    const list = this.zombies, p = this.player;
    for (let i = 0; i < list.length; i++) {
      const a = list[i], { radius: ra, long: la = 0, boss, gut, swarms }: ZombieDef = ZOMBIES[a.kind];
      // Nobody bumps into what lies under water.
      if (a.under || boss || gut || a.fall || a.state === 'climb' || a.state === 'rides' || a.state === 'hold' || a.state === 'flee' || high(a)) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j], { radius: rb, long: lb = 0, boss: huge, gut: sits, swarms: low }: ZombieDef = ZOMBIES[b.kind], min = ra + rb;
        let dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        // Cockroaches run between everybody's feet, but not all on one heap.
        if (b.under || b.fall || huge || sits || !!low !== !!swarms || b.state === 'climb' || b.state === 'rides' || b.state === 'hold' || b.state === 'flee' || high(b) || d2 >= (min + la + lb) ** 2) continue;
        // Long bodies meet where they are closest.
        if (la || lb) for (const s of parts(a)) for (const t of parts(b)) {
          const x = t.x - s.x, z = t.z - s.z, near = x * x + z * z;
          if (near < d2) { dx = x; dz = z; d2 = near; }
        }
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), push = ((min - d) / d) * 0.4;
        a.x -= dx * push; a.z -= dz * push;
        b.x += dx * push; b.z += dz * push;
      }
      if (swarms) continue;
      let dx = a.x - p.x, dz = a.z - p.z;
      if (la) for (const s of parts(a)) if (Math.hypot(s.x - p.x, s.z - p.z) < Math.hypot(dx, dz)) { dx = s.x - p.x; dz = s.z - p.z; }
      const d = Math.hypot(dx, dz), min = ra + PLAYER.radius;
      // A roll goes right through them. Whoever the player ends up inside of is shouldered aside, not moved in a blink.
      if (!p.dead && !p.roll && !(p.felled && a.riding) && d < min && d > 1e-4) {
        const to = Math.min(min, d + SHOULDER * dt);
        a.x += (dx / d) * (to - d); a.z += (dz / d) * (to - d);
      }
      const cart = !p.dead && !p.roll && cartOf(a);
      if (cart) {
        const cx = cart.x - p.x, cz = cart.z - p.z, gap = Math.hypot(cx, cz), room = CART.radius + PLAYER.radius;
        if (gap < room && gap > 1e-4) { const to = Math.min(room, gap + SHOULDER * dt) - gap; a.x += (cx / gap) * to; a.z += (cz / gap) * to; }
      }
    }
  }

  /** Sends more zombies as time passes, from places the player cannot see. */
  private runDirector(dt: number): void {
    this.spawnTimer -= dt;
    if (this.time < DIRECTOR.graceTime || this.spawnTimer > 0) return;
    this.spawnTimer = DIRECTOR.spawnInterval;
    const p = this.player;
    // Hunters left far behind go away, so the pressure stays near the player.
    this.zombies = this.zombies.filter((z) => z.state === 'idle' || z.gut || z.penned !== undefined || z.kind === 'lion' || !!(ZOMBIES[z.kind] as ZombieDef).kneels || Math.hypot(z.x - p.x, z.z - p.z) < 60);
    const hunters = this.zombies.filter((z) => z.state !== 'idle' && z.kind !== 'tarman' && z.penned === undefined && z.kind !== 'lion' && z.kind !== 'penguin' && z.state !== 'rides' && !z.gut && z.nest === undefined && z.kind !== 'clown' && !(z.kind === 'clowncar' && !z.clowns)).length;
    const allowed = DIRECTOR.baseHunters + Math.floor((this.time + (this.level.headStart ?? 0) - DIRECTOR.graceTime) / DIRECTOR.secondsPerExtraHunter);
    if (hunters >= allowed || this.zombies.length >= DIRECTOR.maxAlive) return;

    const spot = this.arrival();
    if (!spot) return;
    const kind = this.pickKind(), { pack = 1 }: ZombieDef = ZOMBIES[kind];
    this.arrive(kind, Math.min(pack, DIRECTOR.maxAlive - this.zombies.length), spot);
  }

  /** One of the nearest places zombies come from that the player cannot see. */
  private arrival(): { x: number; z: number } | null {
    const p = this.player;
    const nearby = this.level.spawns
      .map((s) => ({ s, d: Math.hypot(s.x - p.x, s.z - p.z), walk: this.nav.distanceAt(s.x, s.z) }))
      .filter((o) => o.d > DIRECTOR.minSpawnDistance && o.walk < Infinity)
      .sort((a, b) => a.walk - b.walk)
      .slice(0, 4);
    return nearby.length ? nearby[Math.floor(this.rng() * nearby.length)].s : null;
  }

  private arrive(kind: ZombieId, count: number, spot: { x: number; z: number }): void {
    for (let i = 0; i < count; i++) this.addZombie(kind, spot.x + this.rng() - 0.5, spot.z + this.rng() - 0.5);
  }

  /** Sends the waves. One is over when everyone in it has come and none is left. */
  private runWaves(wave: WaveState, dt: number): void {
    if (wave.rest > 0) {
      if ((wave.rest = Math.max(0, wave.rest - dt)) === 0) this.nextWave(wave);
      return;
    }
    if (!wave.coming.length && !this.zombies.length) {
      wave.rest = WAVES.rest;
      this.events.push({ type: 'waveCleared', wave: wave.number });
      return;
    }
    wave.quiet += dt;
    this.spawnTimer -= dt;
    if (wave.coming.length) {
      if (this.spawnTimer > 0 || this.zombies.length + wave.coming[0].count > waveCrowd(wave.number)) return;
      const spot = this.arrival();
      if (!spot) return;
      const { kind, count } = wave.coming.shift()!;
      this.arrive(kind, count, spot);
      this.spawnTimer = waveInterval(wave.number);
      wave.quiet = 0;
    } else if (wave.quiet > WAVES.recallAfter) {
      wave.quiet = 0;
      for (const z of this.zombies) {
        const lost = Math.hypot(z.x - this.player.x, z.z - this.player.z) > DIRECTOR.minSpawnDistance + 3 || this.nav.distanceAt(z.x, z.z) === Infinity, spot = lost && this.arrival();
        if (spot) { z.x = spot.x + this.rng() - 0.5; z.z = spot.z + this.rng() - 0.5; z.state = 'chase'; }
      }
    }
  }

  private nextWave(wave: WaveState): void {
    const n = ++wave.number;
    wave.coming = planWave(n, this.rng);
    wave.quiet = this.spawnTimer = 0;
    this.strength = waveStrength(n);
    const taken = (o: { x: number; z: number }) => [...this.pickups, ...this.stashes].some((p) => p.x === o.x && p.z === o.z);
    // Guns nobody took stay where they are.
    const gun = WAVES.guns.find((id) => !((WEAPONS[id] as WeaponDef).discard && n < (wave.special ?? -Infinity) + WAVES.again) && !this.player.weapons.some((w) => w.id === id) && !this.pickups.some((p) => 'weapon' in p.kind && p.kind.weapon === id)), at = this.hidingPlace();
    if (at) this.addPickup(gun ? { weapon: gun } : { item: 'ammo' }, at.x, at.z);
    if (at && gun && (WEAPONS[gun] as WeaponDef).discard) wave.special = n;
    const some = <T extends { x: number; z: number }>(list: T[], count: number) => list.filter((o) => !taken(o)).map((o) => ({ o, r: this.rng() })).sort((a, b) => a.r - b.r).slice(0, count).map(({ o }) => o);
    for (const o of some(this.level.items, WAVES.restock.items)) this.addPickup({ item: o.item }, o.x, o.z);
    for (const o of some(this.level.throwables, WAVES.restock.throwables)) this.addPickup({ throwable: o.throwable }, o.x, o.z);
    this.events.push({ type: 'wave', wave: n });
  }

  /** Anywhere the player can walk to, but not right beside them or on top of something else. Null only in a level with no room. */
  private hidingPlace(): { x: number; z: number } | null {
    const { x0, z0, x1, z1 } = this.level.bounds, p = this.player, { away, apart, room } = WAVES.gunPlace;
    for (let i = 0; i < 500; i++) {
      const at = { x: x0 + this.rng() * (x1 - x0), z: z0 + this.rng() * (z1 - z0) };
      if (Math.hypot(at.x - p.x, at.z - p.z) > away && this.nav.distanceAt(at.x, at.z) < Infinity
        && !this.pickups.some((o) => Math.hypot(o.x - at.x, o.z - at.z) < ('weapon' in o.kind ? apart : 2.5)) && !this.colliders.some((c) => distanceTo(c, at.x, at.z) < room)) return at;
    }
    return null;
  }

  private pickKind(): ZombieId {
    const minutes = (this.time + (this.level.headStart ?? 0)) / 60;
    const options = (Object.keys(DIRECTOR.weights) as ZombieId[]).filter((id) => { const { most = Infinity }: ZombieDef = ZOMBIES[id]; return !this.level.without?.includes(id) && this.zombies.filter((z) => z.kind === id).length < most; })
      .map((id) => ({ id, w: (this.level.sends?.[id] ?? 0) + DIRECTOR.weights[id].base + DIRECTOR.weights[id].perMinute * minutes }));
    let roll = this.rng() * options.reduce((sum, o) => sum + o.w, 0);
    for (const o of options) if ((roll -= o.w) < 0) return o.id;
    return 'walker';
  }

  /** How far the player's line of fire runs before a wall or a zombie stops it. */
  sightLength(): number {
    const p = this.player, dx = Math.sin(p.heading), dz = Math.cos(p.heading);
    return this.zombies.reduce(
      (best, z) => (z.under ? best : Math.min(best, rayZombie(z, p.x, p.z, dx, dz, ZOMBIES[z.kind].radius))),
      raycast(this.colliders, p.x, p.z, dx, dz, WEAPONS[this.weapon.id].range),
    );
  }

  /** 0 to 1. Starts over for each shell of a gun that loads them one at a time. */
  get reloadProgress(): number {
    const p = this.player;
    return p.reloading > 0 ? clamp(1 - p.reloading / p.reloadTotal, 0, 1) : 1;
  }
}
