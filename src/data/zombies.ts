import { ATTENDANT } from './attendant';
import type { Affinity, Elemental } from './elements';
import { HAULER } from './hauler';
import { ANCHOR, TOWER } from './anchor';
import { ELEPHANT, RINGMASTER, RING_ATTACKS } from './ringmaster';
import { PUMPER } from './pumper';
import { BEAR } from './polar';
import { CAPTAIN } from './captain';
import { RATKING, RAT_ATTACKS } from './ratking';
import { XP } from './upgrades';

export type ZombieId = 'captain' | 'polar' | 'walker' | 'runner' | 'brute' | 'bloater' | 'matron' | 'crawler' | 'dog' | 'gator' | 'deer' | 'ghoul' | 'tarman' | 'cackler' | 'glutton' | 'rat' | 'roaches' | 'courier' | 'riot' | 'mascot' | 'jumper' | 'vendor' | 'strongman' | 'clowncar' | 'clown' | 'stilts' | 'knives' | 'balloons' | 'double' | 'folded' | 'colossus' | 'hauler' | 'attendant' | 'pumper' | 'ringmaster' | 'elephant' | 'ringgear' | 'ratking' | 'ratmass' | 'rattail' | 'anchor' | 'newsgear' | 'lion' | 'hyena' | 'chimp' | 'rhino' | 'python' | 'vulture' | 'penguin' | 'fishmonger' | 'drowned' | 'diver' | 'crab';

/** What comes out of a zombie that goes off, by itself or shot dead. */
export interface Burst {
  /** Metres the blast reaches. It hurts zombies as well. */
  radius: number;
  zombieDamage: number;
  /** Added on top of `zombieDamage`. */
  zombieElemental?: Elemental;
  knockback: number;
  /** Leaves a puddle that hurts. */
  acid?: boolean;
  /** Zombies thrown out of it, and how many. */
  brood?: { kind: ZombieId; count: number };
}

/** Swims at the player unseen and unhurt, but has to come up before it can bite. */
export interface Lurk {
  speed: number;
  /** Metres from the player at which it comes up, or sooner where the water ends. */
  surfaces: number;
  /** Seconds it takes to come up. It can be shot from the first of them. */
  rise: number;
  /** Seconds after it starts to come up in which it never attacks, however close the player gets. */
  guard: number;
  /** Seconds between two of them coming up, so that a pistol can deal with one after the other. */
  apart: number;
}

/** A run in a nearly straight line with the head down. */
export interface Charge {
  /** Gap to the player at which it can start, metres. */
  from: number;
  to: number;
  /** Speed at which it comes closer from within `to`. */
  stalk: number;
  windup: number;
  speed: number;
  /** Radians a second it can still turn. */
  turn: number;
  /** Metres it runs on past the spot where the player stood. */
  past: number;
  damage: number;
  recover: number;
  /** The same after running into something solid. */
  stunned: number;
  /** Seconds from one charge to the next. */
  wait: number;
}

/** Tentacles in a belly that splits open. */
export interface Gut {
  /** Metres from the player at which it splits, and seconds that takes. */
  opens: number;
  splitting: number;
  /** Metres round the spot it lashes at. The spot is where the player stood as it drew back. */
  radius: number;
}

export interface ZombieDef {
  name: string;
  health: number;
  speed: number;
  radius: number;
  damage: number;
  /** Elemental damage its blow or burst does to the player on top of `damage`. */
  elemental?: Elemental;
  /** Which elements hurt it more or less than usual. */
  affinity?: Affinity;
  /** Elemental damage it takes, after `affinity`, before that element's ailment sets in. */
  tolerance: number;
  /** Gap between bodies at which it starts a swing, metres. */
  reach: number;
  windup: number;
  recover: number;
  xp: number;
  /** 1 takes full knockback, 0 none. */
  pushability: number;
  /** How far it notices the player while idle. */
  senseRadius: number;
  /** Bursts instead of swinging, `reach` metres from the player and after a `windup` of spasms. `damage` is what the burst does. */
  bursts?: Burst;
  /** Springs at the player from `reach` metres away instead of swinging, and bites whoever it lands on. */
  leaps?: { speed: number; seconds: number };
  /** Long bodies reach this many metres ahead of and behind their middle, with `radius` round each end. */
  long?: number;
  /** Placed in water it hides under it. */
  lurks?: Lurk;
  /** Runs the player down from afar. From closer it only stalks, until `reach`. */
  charges?: Charge;
  /** Floats: nothing knocks it over. It waits for the player to come near or to wound it, whatever noise they make. */
  haunts?: true;
  /** Sits where it was put, and lashes out with what is in its belly. `windup`, `recover` and `reach` are those of a lash. */
  gut?: Gut;
  /** A swarm on the ground. It runs under everybody's feet and hurts whoever stands in it, this many seconds apart. */
  swarms?: { every: number };
  /** Part of a boss, see src/sim/boss.ts. Nothing pushes it, and it follows rules of its own. */
  boss?: true;
  /** How many the director sends at a time. */
  pack?: number;
  /** The director sends none while this many are about. */
  most?: number;
  /** Radians a second it turns on foot, if not as fast as everybody else. */
  turn?: number;
  /** Share of the damage of a bullet that gets through to it. */
  soaks?: number;
  /** Cards against this kind work on it as well. */
  like?: ZombieId;
  /** Cannot be killed. Out of health it is down on one knee for `seconds`, where nothing hurts it, and takes `rises` more to stand up. */
  kneels?: { seconds: number; rises: number };
  /** Never leaves an item, or a swarm would shower the player with them. */
  dropsNothing?: boolean;
}

/** What a bloater leaves behind, shot or not. */
export const BURST = { radius: 2.8, zombieDamage: 45, zombieElemental: { acid: 5 }, knockback: 6, acid: true } satisfies Burst;

/** Seconds until a zombie that was knocked off its feet is up again. */
export const KNOCKED_DOWN = 1.6;

export const BROOD = {
  count: 8,
  /** Fewer come out while this many crawl about, which keeps the frame rate up. */
  maxCrawlers: 24,
  /** Seconds they fly, when nothing can hurt them and they cannot bite. */
  flight: 0.5,
  /** Metres they are thrown, at least and at most. */
  near: 1.1,
  far: 2.6,
} as const;

/** A dead bike courier, for as long as he is on his bike. Off it he is a runner. Seconds, metres, and radians a second. */
export const COURIER = {
  /** On his way to the player, and while he rides them down. */
  cruise: 6.2, speed: 9.4, turn: 2.6, ridingTurn: 0.55,
  /** Metres from which he starts a run, and seconds he rings his bell before it. */
  from: 7, to: 24, bell: 0.75,
  /** Metres he rides on past the player before he turns. */
  past: 9, damage: 20, wait: 2.6,
  /** Share of his health at which he falls off. */
  falls: 0.5,
  crash: 0.9, slides: 3.5, stunned: 1.6,
  /** Seconds the player lies on the ground, and is left alone after that. */
  felled: 0.9, safe: 0.5, throws: 7,
} as const;

/** A riot cop. His shield stops every bullet that comes from within `arc` degrees of where he looks. */
export const SHIELD = { arc: 65, /** Seconds it is out of the way after a blow that missed, and after a blast. */ missed: 1, blasted: 2.5 } as const;

/** Somebody in a mascot's costume holds on to the player. A roll gets them out of it. */
export const HUG = { seconds: 1.6, every: 0.4, damage: 6, /** How much faster he runs while the costume burns. */ burning: 2.3 } as const;

/** Somebody falls off a building. The shadow shows where for as long as it takes. */
export const FALL = { seconds: 1, high: 14, radius: 0.9, damage: 18, down: 1.2, /** Shares of them that are dead on the ground, and that only crawl. */ dies: 0.3, crawls: 0.3, crawl: 1.3 } as const;

/** The cart a hot dog vendor pushes, its middle `ahead` metres in front of him. Its tank blows up. */
export const CART = {
  ahead: 1.15, hx: 0.55, hz: 0.95, radius: 0.75, health: 70,
  ram: 7, seconds: 0.43, knock: 9,
  blast: { damage: 150, radius: 4.4, knockback: 13, own: 0.26, elemental: { fire: 12 } },
} as const;

/** The circus strongman: he throws his barbell, and has to walk over and fetch it. Until he has it back he only swings his fists. */
export const STRONGMAN = {
  /** Metres from which he throws, and to where. */
  from: 4.5, to: 13, aims: 0.9, thrown: 0.6, fetches: 1.1, wait: 3.5, damage: 32, knock: 14, flies: 13, /** Metres it goes at most. */ far: 15, wide: 0.75, /** What it does to zombies in its way. */ zombies: 90,
  slam: { radius: 2.4, damage: 26, windup: 0.8, knock: 11 },
} as const;

/** A tiny car that far too many clowns climb out of. */
export const CLOWNCAR = {
  clowns: 8, every: 0.35, speed: 8.5, turn: 1.7, /** Metres from the player at which it stops. */ stops: 7.5, /** Seconds after which it stops wherever it is. */ latest: 7, ram: 18, knock: 12,
  blast: { damage: 130, radius: 4, knockback: 12, own: 0.28, elemental: { fire: 8 } },
} as const;

/** Four metres tall on his stilts. A bullet that hits him down here hits those. */
export const STILTS = {
  wood: 95, /** Metres from him that a foot can come down, and round that spot in which it hurts. */ far: 3.6, radius: 0.95, stomp: 0.8, lifts: 0.6, damage: 24, knock: 8,
  /** Seconds he takes to fall over, and how long he lies. Whoever he falls on is crushed. */
  topples: 0.9, tall: 3.8, wide: 0.7, crush: 160, player: 22, crawl: 1.7,
} as const;

/** A knife thrower. The gaps between his three knives are wide enough to step into. */
export const KNIVES = { keeps: 10.5, backs: 7, far: 15, fan: 15, damage: 11, flies: 13, wait: 1.7, pace: 0.8 } as const;

/** A balloon seller: what is in his balloons is not helium. */
export const BALLOONS = {
  bunch: 8, near: 14, wait: 2.4, drifts: 1.35, turn: 0.9, /** Seconds until one pops by itself. */ lasts: 11, size: 0.42, most: 9,
  pop: { radius: 1.9, zombieDamage: 42, zombieElemental: { acid: 8 }, knockback: 4, acid: true }, damage: 10, elemental: { acid: 7 },
  all: { radius: 3.4, zombieDamage: 85, zombieElemental: { acid: 14 }, knockback: 8, acid: true },
} as const;

/** Seconds a mirror double takes to step out of the glass, and a contortionist to unfold. */
export const DOUBLE = { steps: 0.6 } as const;
export const FOLDED = { unfolds: 0.9 } as const;

export const ZOMBIES = {
  walker: {
    name: 'Walker', health: 54, tolerance: 20, speed: 1.9, radius: 0.42, damage: 12, reach: 0.55,
    windup: 0.45, recover: 0.7, xp: XP.perZombie.walker, pushability: 1, senseRadius: 12,
  },
  runner: {
    name: 'Runner', health: 32, tolerance: 15, speed: 4.3, radius: 0.36, damage: 8, reach: 0.5,
    windup: 0.28, recover: 0.6, xp: XP.perZombie.runner, pushability: 1.2, senseRadius: 15,
    affinity: { ice: 1.5 },
  },
  brute: {
    name: 'Brute', health: 260, tolerance: 60, speed: 1.55, radius: 0.62, damage: 30, reach: 0.8,
    windup: 0.75, recover: 1.1, xp: XP.perZombie.brute, pushability: 0.2, senseRadius: 14,
    affinity: { fire: 0.6, ice: 0.6, electric: 1.5 },
  },
  bloater: {
    name: 'Bloater', health: 110, tolerance: 30, speed: 1.4, radius: 0.5, damage: 25, reach: 1.5,
    windup: 1.2, recover: 0, xp: XP.perZombie.bloater, pushability: 0.4, senseRadius: 13, bursts: BURST,
    elemental: { acid: 10 }, affinity: { fire: 1.5, acid: 0 },
  },
  /** Goes off well short of the player, so her brood is the danger and not the blast. */
  matron: {
    name: 'Matron', health: 140, tolerance: 40, speed: 1.5, radius: 0.6, damage: 15, reach: 4.2,
    windup: 1.1, recover: 0, xp: XP.perZombie.matron, pushability: 0.3, senseRadius: 14,
    bursts: { radius: 2.4, zombieDamage: 30, knockback: 6, brood: { kind: 'crawler', count: BROOD.count } },
    affinity: { fire: 0.75, electric: 1.5 },
  },
  crawler: {
    name: 'Crawler', health: 10, tolerance: 8, speed: 3, radius: 0.24, damage: 5, reach: 0.35,
    windup: 0.35, recover: 0.7, xp: XP.perZombie.crawler, pushability: 1.4, senseRadius: 15, dropsNothing: true,
    affinity: { fire: 1.5, acid: 1.5 },
  },
  /** Faster than the player, so it cannot be outrun. It crouches, then leaps in a straight line, and stepping aside makes it miss. */
  dog: {
    name: 'Dog', health: 30, tolerance: 15, speed: 6, radius: 0.36, damage: 10, reach: 2.7,
    windup: 0.42, recover: 0.85, xp: XP.perZombie.dog, pushability: 1.1, senseRadius: 18,
    leaps: { speed: 11, seconds: 0.34 }, pack: 3,
    affinity: { ice: 1.5, electric: 1.25 },
  },
  /**
   * Nothing can hurt it under water. It comes up with time enough for someone with a plain pistol to see it and kill it before it bites:
   * 7 bullets take 1.4 seconds, and the first bite comes 2.5 seconds after it shows, at the earliest.
   */
  gator: {
    name: 'Alligator', health: 120, tolerance: 40, speed: 2.3, radius: 0.45, long: 0.8, damage: 22, reach: 1.9,
    windup: 0.55, recover: 1.1, xp: XP.perZombie.gator, pushability: 0.25, senseRadius: 14,
    leaps: { speed: 7.5, seconds: 0.3 }, lurks: { speed: 3.2, surfaces: 6.8, rise: 0.8, guard: 2, apart: 3.2 },
    affinity: { fire: 0.75, ice: 1.5, electric: 1.5 },
  },
  /** Runs at the player with its antlers from far off, and rears up to strike with its hooves from close by. In between it only stalks. */
  deer: {
    name: 'Deer', health: 72, tolerance: 25, speed: 4.2, radius: 0.4, long: 0.5, damage: 14, reach: 0.45,
    windup: 0.7, recover: 0.8, xp: XP.perZombie.deer, pushability: 0.6, senseRadius: 16,
    charges: { from: 5, to: 10.5, stalk: 1.9, windup: 0.9, speed: 10.5, turn: 0.7, past: 3.5, damage: 22, recover: 1.1, stunned: 1.8, wait: 2.5 },
    affinity: { fire: 1.5 },
  },
  /** White and wrinkled, all mouth. It takes the brute's place in the sewers. */
  ghoul: {
    name: 'Ghoul', health: 260, tolerance: 60, speed: 1.7, radius: 0.62, damage: 30, reach: 0.8,
    windup: 0.75, recover: 1.1, xp: XP.perZombie.ghoul, pushability: 0.2, senseRadius: 14,
    affinity: { ice: 0.6, acid: 0.6, fire: 1.5 }, like: 'brute',
  },
  /** A stalker. Nothing kills him: when his health is gone he drops to one knee, and gets up again with all of it. He never loses the player's trail. */
  tarman: {
    name: 'Tar Man', health: 260, tolerance: 60, speed: 1.9, radius: 0.45, damage: 20, reach: 0.6,
    windup: 0.55, recover: 0.8, xp: XP.perZombie.tarman, pushability: 0.35, senseRadius: 18,
    kneels: { seconds: 10, rises: 1.2 },
  },
  /** Hangs in the dark and laughs until the player comes near. Then she flies at them, drifts past and comes again. */
  cackler: {
    name: 'Laughing Woman', health: 150, tolerance: 45, speed: 4.6, radius: 0.38, damage: 16, reach: 0.6,
    windup: 0.45, recover: 0.7, xp: XP.perZombie.cackler, pushability: 0.5, senseRadius: 9.5,
    charges: { from: 0.6, to: 11, stalk: 3.4, windup: 0.8, speed: 11.5, turn: 0.9, past: 4, damage: 24, recover: 0.8, stunned: 1.3, wait: 1.6 },
    haunts: true, affinity: { fire: 1.5 },
  },
  /** Never gets up. `reach` counts from the edge of its body, so its tentacles come 6 m from its middle. */
  glutton: {
    name: 'Glutton', health: 420, tolerance: 80, speed: 0, radius: 1.1, damage: 24, reach: 4.5,
    windup: 0.7, recover: 0.7, xp: XP.perZombie.glutton, pushability: 0, senseRadius: 9,
    gut: { opens: 7.5, splitting: 1, radius: 0.9 },
    affinity: { fire: 1.25, electric: 1.25, acid: 0.6 },
  },
  rat: {
    name: 'Rat', health: 24, tolerance: 12, speed: 5.2, radius: 0.3, damage: 7, reach: 1.9,
    windup: 0.3, recover: 0.7, xp: XP.perZombie.rat, pushability: 1.3, senseRadius: 16,
    leaps: { speed: 8.5, seconds: 0.28 }, pack: 4,
    affinity: { fire: 1.5, electric: 1.25 },
  },
  /** One of these is a whole patch of them, and its health is how many are left. */
  roaches: {
    name: 'Cockroaches', health: 36, tolerance: 14, speed: 3.3, radius: 0.7, damage: 4, reach: 0,
    windup: 0, recover: 0, xp: XP.perZombie.roaches, pushability: 0.3, senseRadius: 15, dropsNothing: true,
    swarms: { every: 0.4 },
    affinity: { fire: 2, ice: 1.25, acid: 0.5 },
  },
  /** Rides the player down on his bike, see COURIER. What stands here is what he is like without it. */
  courier: {
    name: 'Bike Courier', health: 60, tolerance: 14, speed: 4.3, radius: 0.4, damage: 8, reach: 0.5,
    windup: 0.28, recover: 0.6, xp: XP.perZombie.courier, pushability: 0.8, senseRadius: 34, most: 2,
    affinity: { ice: 1.5, electric: 1.5 }, like: 'runner',
  },
  /** Behind his shield, see SHIELD. He turns slowly enough to be walked round. */
  riot: {
    name: 'Riot Cop', health: 110, tolerance: 40, speed: 1.65, radius: 0.5, damage: 16, reach: 0.75,
    windup: 0.7, recover: 0.9, xp: XP.perZombie.riot, pushability: 0.3, senseRadius: 14, turn: 1.5,
    affinity: { fire: 0.75, electric: 1.75 },
  },
  /** Hugs, see HUG. All that plush stops most of a bullet, and burns like straw. */
  mascot: {
    name: 'Mascot', health: 230, tolerance: 14, speed: 1.7, radius: 0.75, damage: 0, reach: 0.7,
    windup: 0.6, recover: 1.3, xp: XP.perZombie.mascot, pushability: 0.25, senseRadius: 13, soaks: 0.55,
    affinity: { fire: 3, ice: 0.6 },
  },
  /** Falls off a building, see FALL. Whoever gets up again is a walker. */
  jumper: {
    name: 'Jumper', health: 40, tolerance: 15, speed: 1.3, radius: 0.4, damage: 9, reach: 0.4,
    windup: 0.45, recover: 0.8, xp: XP.perZombie.jumper, pushability: 1, senseRadius: 14, like: 'walker',
  },
  /** Pushes his cart, see CART, and is a walker without it. */
  vendor: {
    name: 'Hot Dog Vendor', health: 95, tolerance: 28, speed: 1.9, radius: 0.55, damage: 20, reach: 0.55,
    windup: 0.6, recover: 1.1, xp: XP.perZombie.vendor, pushability: 0.4, senseRadius: 14, turn: 2.2,
    affinity: { fire: 1.25 },
  },
  /** Throws his barbell, see STRONGMAN. */
  strongman: {
    name: 'Strongman', health: 330, tolerance: 65, speed: 1.75, radius: 0.62, damage: 24, reach: 0.8,
    windup: 0.75, recover: 1, xp: XP.perZombie.strongman, pushability: 0.15, senseRadius: 17,
    affinity: { fire: 1.25, ice: 0.75 }, like: 'brute',
  },
  /** See CLOWNCAR. Shot to pieces it goes off, with whoever is still inside. */
  clowncar: {
    name: 'Clown Car', health: 130, tolerance: 60, speed: 0, radius: 0.85, long: 0.5, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: XP.perZombie.clowncar, pushability: 0, senseRadius: 24, dropsNothing: true, most: 1,
    affinity: { fire: 1.5, ice: 0.25, acid: 0.5 },
  },
  clown: {
    name: 'Clown', health: 17, tolerance: 9, speed: 5, radius: 0.28, damage: 6, reach: 0.45,
    windup: 0.25, recover: 0.5, xp: XP.perZombie.clown, pushability: 1.5, senseRadius: 18, dropsNothing: true,
    affinity: { fire: 1.5, electric: 1.25 }, like: 'runner',
  },
  /** See STILTS. This is what he is like once he crawls. */
  stilts: {
    name: 'Stilt Walker', health: 60, tolerance: 30, speed: 2.5, radius: 0.5, damage: 12, reach: 0.5,
    windup: 0.45, recover: 0.8, xp: XP.perZombie.stilts, pushability: 0.35, senseRadius: 19,
    affinity: { fire: 1.75 },
  },
  /** See KNIVES. */
  knives: {
    name: 'Knife Thrower', health: 58, tolerance: 20, speed: 2.7, radius: 0.4, damage: 9, reach: 0.45,
    windup: 0.7, recover: 0.9, xp: XP.perZombie.knives, pushability: 0.9, senseRadius: 17,
    affinity: { electric: 1.5 },
  },
  /** See BALLOONS. */
  balloons: {
    name: 'Balloon Seller', health: 70, tolerance: 26, speed: 1.35, radius: 0.45, damage: 9, reach: 0.5,
    windup: 0.5, recover: 0.4, xp: XP.perZombie.balloons, pushability: 0.6, senseRadius: 16,
    affinity: { acid: 0 },
  },
  /** Steps out of a mirror and looks exactly like the player, without a gun. */
  double: {
    name: 'Mirror Double', health: 95, tolerance: 30, speed: 4.6, radius: 0.4, damage: 15, reach: 3.1,
    windup: 0.4, recover: 0.8, xp: XP.perZombie.double, pushability: 0.7, senseRadius: 0,
    leaps: { speed: 11, seconds: 0.32 }, affinity: { ice: 1.5 },
  },
  /** Comes unfolded out of a box, and runs on all fours. */
  folded: {
    name: 'Contortionist', health: 40, tolerance: 14, speed: 5.6, radius: 0.36, damage: 10, reach: 2.1,
    windup: 0.3, recover: 0.7, xp: XP.perZombie.folded, pushability: 1.2, senseRadius: 18,
    leaps: { speed: 9.5, seconds: 0.26 }, affinity: { fire: 1.25, ice: 1.5 },
  },
  // ---- the animals of the zoo. What they do is in zoobeasts.ts.
  /** Can be driven off, and never killed by the player. */
  lion: {
    name: 'The Lion', health: 400, tolerance: 120, speed: 8.4, radius: 0.5, long: 0.8, damage: 26, reach: 6,
    windup: 0.7, recover: 0.9, xp: XP.perZombie.lion, pushability: 0, senseRadius: 99, dropsNothing: true, most: 0,
    affinity: { fire: 1.25, ice: 0.75 },
  },
  hyena: {
    name: 'Hyena', health: 46, tolerance: 18, speed: 6.4, radius: 0.4, long: 0.35, damage: 11, reach: 2.9,
    windup: 0.4, recover: 0.5, xp: XP.perZombie.hyena, pushability: 1, senseRadius: 19, pack: 3,
    affinity: { ice: 1.5 },
  },
  chimp: {
    name: 'Chimpanzee', health: 48, tolerance: 18, speed: 5.5, radius: 0.38, damage: 12, reach: 0.55,
    windup: 0.5, recover: 0.6, xp: XP.perZombie.chimp, pushability: 0.9, senseRadius: 15,
    affinity: { fire: 1.5 },
  },
  rhino: {
    name: 'Rhinoceros', health: 620, tolerance: 120, speed: 2.6, radius: 0.8, long: 1, damage: 34, reach: 0.5,
    windup: 1, recover: 1.1, xp: XP.perZombie.rhino, pushability: 0.04, senseRadius: 22, soaks: 0.75, most: 1,
    affinity: { electric: 1.5, fire: 0.8 },
  },
  python: {
    name: 'Python', health: 120, tolerance: 30, speed: 2.2, radius: 0.3, damage: 6, reach: 1.7,
    windup: 0.6, recover: 1.4, xp: XP.perZombie.python, pushability: 0.3, senseRadius: 9,
    affinity: { ice: 2, fire: 1.25, acid: 0.75 },
  },
  vulture: {
    name: 'Vulture', health: 26, tolerance: 12, speed: 6, radius: 0.35, damage: 13, reach: 0.4,
    windup: 0.6, recover: 1, xp: XP.perZombie.vulture, pushability: 1, senseRadius: 22,
    affinity: { fire: 2, electric: 1.5 },
  },
  penguin: {
    name: 'Penguin', health: 15, tolerance: 9, speed: 2, radius: 0.28, damage: 6, reach: 0.3,
    windup: 0.35, recover: 0.6, xp: XP.perZombie.penguin, pushability: 1.5, senseRadius: 20, dropsNothing: true, pack: 5,
    affinity: { ice: 0.25, fire: 1.75, electric: 1.5 },
  },
  /** Throws cleavers and then comes running with a hook, see MONGER. */
  fishmonger: {
    name: 'Fishmonger', health: 95, tolerance: 34, speed: 2.3, radius: 0.46, damage: 14, reach: 0.5,
    windup: 0.55, recover: 0.7, xp: XP.perZombie.fishmonger, pushability: 0.6, senseRadius: 17, most: 3,
    affinity: { electric: 1.25 },
  },
  /** Bloated with river water. Climbs out of it anywhere along the edge. */
  drowned: {
    name: 'Drowned', health: 62, tolerance: 30, speed: 1.9, radius: 0.46, damage: 13, reach: 0.55,
    windup: 0.5, recover: 0.6, xp: XP.perZombie.drowned, pushability: 0.7, senseRadius: 14,
    affinity: { fire: 0.5, electric: 1.75, ice: 1.25 },
  },
  /** In an old brass helmet and lead boots. Slow, and one blow is enough to remember him by. Bullets go through the suit as through anybody. */
  diver: {
    name: 'Deep Diver', health: 260, tolerance: 70, speed: 1.25, radius: 0.58, damage: 32, reach: 0.75,
    windup: 0.85, recover: 1, xp: XP.perZombie.diver, pushability: 0.12, senseRadius: 15, most: 2, turn: 3.2,
    affinity: { fire: 0.6, electric: 1.5 },
  },
  /** Small and quick. They pour out of the traps. */
  crab: {
    name: 'River Crab', health: 20, tolerance: 12, speed: 4.4, radius: 0.3, damage: 6, reach: 1.5,
    windup: 0.3, recover: 0.65, xp: XP.perZombie.crab, pushability: 1.3, senseRadius: 14, dropsNothing: true, pack: 4,
    leaps: { speed: 7, seconds: 0.26 }, affinity: { ice: 0.75, electric: 1.5 },
  },
  /** One of the three heads of the alligator on the bridge. What it does, and how hard it hits, is in boss.ts. */
  colossus: {
    name: 'Colossus', health: 3000, tolerance: 110, speed: 0, radius: 1.25, long: 1.9, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 260, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 0.8, acid: 0.25, ice: 1.25, electric: 1.25 },
  },
  /** The trucker of the parking lot. What he does, and how hard he hits, is in hauler.ts. */
  hauler: {
    name: 'The Long Hauler', health: HAULER.health, tolerance: 130, speed: 0, radius: HAULER.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 600, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 1.25, acid: 0 },
  },
  /** The mutated man on the roof of the garage. What he does, and how hard he hits, is in attendant.ts. */
  attendant: {
    name: 'The Attendant', health: ATTENDANT.health, tolerance: 140, speed: 0, radius: ATTENDANT.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 700, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { ice: 0.75, acid: 1.25 },
  },
  /** The man from the gas station with his flamethrower. What he does, and how hard he hits, is in pumper.ts. */
  pumper: {
    name: 'The Pump Jockey', health: PUMPER.health, tolerance: 130, speed: 0, radius: PUMPER.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 800, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 0.15, ice: 1.6 },
  },
  /** The rats of the sewers, tied together by their tails. What it does, and how hard it hits, is in ratking.ts. */
  ratking: {
    name: 'The Rat King', health: RATKING.health, tolerance: 130, speed: 0, radius: RATKING.radius.whole, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 900, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true, like: 'rat',
    affinity: { fire: 1.25, acid: 0.75 },
  },
  /** One of the three it splits into. They share its health. */
  ratmass: {
    name: 'The Rat King', health: RATKING.health, tolerance: 80, speed: 0, radius: RATKING.radius.mass, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 900, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true, like: 'rat',
    affinity: { fire: 1.25, acid: 0.75 },
  },
  /** The tail it reels somebody in with. Shot to pieces it lets go, and the Rat King itself loses nothing. */
  rattail: {
    name: 'Tail', health: RAT_ATTACKS.grab.health, tolerance: 1e6, speed: 0, radius: RAT_ATTACKS.grab.wide, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 0, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true, like: 'rat',
  },
  /** The man who reads the news. What he does, and how hard he hits, is in anchor.ts. */
  anchor: {
    name: 'The Anchor', health: ANCHOR.health, tolerance: 135, speed: 0, radius: ANCHOR.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 1000, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { electric: 1.4, acid: 0.8 },
  },
  /** Light towers, the camera and the lights over his mirror. Shot to pieces they do what anchor.ts says, and he himself loses nothing. */
  newsgear: {
    name: 'Equipment', health: TOWER.health, tolerance: 1e6, speed: 0, radius: 0.55, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 0, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
  },
  /** Snowflake, the polar bear. What he does, and how hard he hits, is in polar.ts. */
  polar: {
    name: 'Snowflake', health: BEAR.health, tolerance: 260, speed: 0, radius: BEAR.radius, long: 1.15, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 1250, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 1.6, ice: 0, electric: 1.1 },
  },
  /** The Captain. What he does, and how hard he hits, is in captain.ts. */
  captain: {
    name: 'The Captain', health: CAPTAIN.health, tolerance: 230, speed: 0, radius: CAPTAIN.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 1350, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 0.7, electric: 1.5 },
  },
  /** The Ringmaster. What he does, and how hard he hits, is in ringmaster.ts. */
  ringmaster: {
    name: 'The Ringmaster', health: RINGMASTER.health, tolerance: 140, speed: 0, radius: RINGMASTER.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 1150, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { fire: 0.8, ice: 1.3 },
  },
  elephant: {
    name: 'His Elephant', health: ELEPHANT.health, tolerance: 220, speed: 0, radius: ELEPHANT.radius, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 0, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
    affinity: { electric: 1.3, acid: 0.7 },
  },
  /** The cannon while he is in it, and his boxes. Shot to pieces they do what ringmaster.ts says, and he himself loses nothing. */
  ringgear: {
    name: 'Prop', health: RING_ATTACKS.cannon.health, tolerance: 1e6, speed: 0, radius: 0.9, damage: 0, reach: 0,
    windup: 1, recover: 1, xp: 0, pushability: 0, senseRadius: 99, boss: true, dropsNothing: true,
  },
} satisfies Record<ZombieId, ZombieDef>;

export const PUDDLE = {
  /** Metres at its widest, and seconds to spread that far. */
  radius: 2.3,
  spread: 0.3,
  /** Seconds it stays whole, then seconds it takes to evaporate from the edge inward. */
  lasts: 6,
  evaporates: 5,
  /** Hurts the player with this much acid, this many seconds apart, for as long as they stand in it. */
  damage: 6,
  interval: 0.5,
} as const;

/** How many zombies the street sends after the player, and which kinds. */
export const DIRECTOR = {
  /** Seconds before the first extra zombies arrive. */
  graceTime: 12,
  baseHunters: 4,
  /** One more hunter is allowed for every this many seconds. */
  secondsPerExtraHunter: 14,
  maxAlive: 34,
  spawnInterval: 1.3,
  minSpawnDistance: 19,
  /** Weight of each kind = base + perMinute * minutes played. */
  weights: {
    walker: { base: 10, perMinute: 0 },
    runner: { base: 1, perMinute: 1.5 },
    brute: { base: 0, perMinute: 0.5 },
    bloater: { base: 0.8, perMinute: 0.6 },
    matron: { base: 0.5, perMinute: 0.4 },
    dog: { base: 0.4, perMinute: 0.5 },
    // Only ever born from a matron.
    crawler: { base: 0, perMinute: 0 },
    // Only where a level places them, or asks for them in `sends`.
    gator: { base: 0, perMinute: 0 },
    deer: { base: 0, perMinute: 0 },
    ghoul: { base: 0, perMinute: 0 },
    tarman: { base: 0, perMinute: 0 },
    cackler: { base: 0, perMinute: 0 },
    glutton: { base: 0, perMinute: 0 },
    rat: { base: 0, perMinute: 0 },
    roaches: { base: 0, perMinute: 0 },
    courier: { base: 0, perMinute: 0 }, riot: { base: 0, perMinute: 0 }, mascot: { base: 0, perMinute: 0 }, jumper: { base: 0, perMinute: 0 }, vendor: { base: 0, perMinute: 0 },
    strongman: { base: 0, perMinute: 0 }, clowncar: { base: 0, perMinute: 0 }, clown: { base: 0, perMinute: 0 }, stilts: { base: 0, perMinute: 0 }, knives: { base: 0, perMinute: 0 }, balloons: { base: 0, perMinute: 0 }, double: { base: 0, perMinute: 0 }, folded: { base: 0, perMinute: 0 },
    lion: { base: 0, perMinute: 0 }, hyena: { base: 0, perMinute: 0 }, chimp: { base: 0, perMinute: 0 }, rhino: { base: 0, perMinute: 0 }, python: { base: 0, perMinute: 0 }, vulture: { base: 0, perMinute: 0 }, penguin: { base: 0, perMinute: 0 },
    // Only on the docks.
    fishmonger: { base: 0, perMinute: 0 }, drowned: { base: 0, perMinute: 0 }, diver: { base: 0, perMinute: 0 }, crab: { base: 0, perMinute: 0 },
    colossus: { base: 0, perMinute: 0 },
    hauler: { base: 0, perMinute: 0 },
    attendant: { base: 0, perMinute: 0 },
    pumper: { base: 0, perMinute: 0 },
    ratking: { base: 0, perMinute: 0 }, ratmass: { base: 0, perMinute: 0 }, rattail: { base: 0, perMinute: 0 },
    anchor: { base: 0, perMinute: 0 }, newsgear: { base: 0, perMinute: 0 }, polar: { base: 0, perMinute: 0 }, captain: { base: 0, perMinute: 0 }, ringmaster: { base: 0, perMinute: 0 }, elephant: { base: 0, perMinute: 0 }, ringgear: { base: 0, perMinute: 0 },
  } satisfies Record<ZombieId, { base: number; perMinute: number }>,
};
