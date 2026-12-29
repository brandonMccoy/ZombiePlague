import type { Affinity, Elemental } from './elements';
import { CAN_FIRE } from './pumper';
import type { GroundDef } from './throwables';
import type { ZombieId } from './zombies';

/** What a bullet can hit besides zombies. Buildings are brick. */
export type Surface = 'brick' | 'car' | 'metal' | 'pole' | 'wood' | 'flesh';

/**
 * Street furniture. `size` is the footprint [x, z] in metres before rotation.
 * `low` props stop bodies but bullets fly over them.
 */
export interface PropDef { size: [number, number]; round?: boolean; low?: boolean; solid?: false; /** What bullets hit. Only matters for tall props. */ surface?: Surface; /** Left out for things that no element can harm. Bullets do them no damage. */ harm?: Harm; /** It goes off when shot, caught in a blast, or once the elements have used up its health. */ /** It takes many bullets instead of one, and this is what it does once damaged. */ shocks?: Shocks; explodes?: Explosive; /** Where it burns: x, height and z from its middle, metres. It burns for good. */ fires?: [number, number, number][]; /** Police lights flash above it. */ beacon?: true; /** Zombies keep coming out of it. Bullets hurt it, and it is gone once its health is. */ nests?: Nests }

/** A nest and what lives in it. */
export interface Nests {
  kind: ZombieId;
  /** Metres at which it notices the player. Farther away it sends nobody. */
  near: number;
  /** Seconds until the first comes out, and from one to the next. */
  first: number;
  every: number;
  /** How many of its own can be about at a time. */
  most: number;
  /** What tearing it down is worth. */
  xp: number;
}

/** What a barrel or tank does when it goes off. */
export interface Explosive {
  /** Physical damage in the middle. */
  damage: number;
  elemental?: Elemental;
  /** Metres it reaches. */
  radius: number;
  knockback: number;
  /** Share of the damage the player takes. */
  own: number;
  /** What is left burning. */
  ground?: GroundDef;
}

/** What a broken power unit does to whoever comes near. */
export interface Shocks {
  /** Share of its health at which it breaks open and starts. */
  below: number;
  /** Metres from its middle that its bolts reach. */
  radius: number;
  /** Seconds between bolts, and what each does to a zombie. */
  every: number;
  elemental: Elemental;
  /** Share of that the player takes. */
  own: number;
}

/** Seconds until a blast sets off the next barrel: at least this much, and up to this much more. */
export const CHAIN = { least: 0.09, most: 0.16 };

/** `health` is the elemental damage that ruins it. `tolerance` and `affinity` work as they do for zombies. */
export interface Harm { health: number; tolerance: number; affinity?: Affinity }

/** Ailments last this many times longer on objects than on bodies. */
export const OBJECT_AILMENTS_LAST = 3;

/** What a burning object does to whoever stands this close to its edge, metres, each time its fire flares. */
export const HEAT = { reach: 0.7, damage: 4 };

const CAR: Harm = { health: 450, tolerance: 90, affinity: { ice: 0.5, acid: 1.5, electric: 1.5 } };
const WOOD = (health: number, tolerance: number): Harm => ({ health, tolerance, affinity: { fire: 1.5, ice: 0.5, electric: 0 } });

/** Fire has to heat it up first, so it burns a moment before it goes. Ice and acid do nothing. */
const VOLATILE = (health: number): Harm => ({ health, tolerance: 15, affinity: { ice: 0, acid: 0 } });

export const PROPS = {
  sedan: { harm: CAR, size: [4.3, 1.9], surface: 'car' },
  taxi: { harm: CAR, size: [4.3, 1.9], surface: 'car' },
  police: { harm: CAR, size: [4.5, 1.9], surface: 'car', beacon: true },
  burntcar: { size: [4.3, 1.9], surface: 'metal' },
  ambulance: { harm: CAR, size: [5.8, 2.3], surface: 'car' },
  bus: { harm: CAR, size: [10.5, 2.7], surface: 'car' },
  container: { size: [6, 2.5], surface: 'metal' },
  barrier: { size: [2.4, 0.6], low: true },
  sandbags: { size: [2.4, 0.8], low: true },
  dumpster: { harm: { health: 300, tolerance: 60, affinity: { acid: 1.5 } }, size: [2.2, 1.3], surface: 'metal' },
  bench: { harm: WOOD(120, 25), size: [2, 0.6], low: true },
  crate: { harm: WOOD(120, 25), size: [1.2, 1.2], surface: 'wood' },
  lamp: { size: [0.36, 0.36], round: true, surface: 'pole' },
  hydrant: { size: [0.5, 0.5], round: true, low: true },
  tree: { harm: WOOD(300, 50), size: [0.7, 0.7], round: true, surface: 'wood' },
  firebarrel: { size: [0.8, 0.8], round: true, low: true, fires: [[0, 1.05, 0]] },
  fence: { size: [6, 0.2], low: true },
  trash: { harm: WOOD(60, 12), size: [1, 1], solid: false },
  barrel: {
    harm: VOLATILE(45), size: [0.62, 0.62], round: true, surface: 'metal',
    explodes: { damage: 120, radius: 4.2, knockback: 11, own: 0.4 },
  },
  // Small, and the hardest hitting of the three.
  propane: {
    harm: VOLATILE(30), size: [0.54, 0.54], round: true, surface: 'metal',
    explodes: { damage: 190, radius: 5.4, knockback: 16, own: 0.36 },
  },
  // A weaker blast, but the fuel burns on.
  fueldrum: {
    harm: VOLATILE(45), size: [0.68, 0.68], round: true, surface: 'metal',
    explodes: {
      damage: 70, elemental: { fire: 30 }, radius: 4.2, knockback: 7, own: 0.4,
      ground: { radius: 3.8, lasts: 10, fades: 3, elemental: { fire: 3 }, buildup: 1, hurtsPlayer: true },
    },
  },
  // Thrown by the boss of the gas station.
  gascan: {
    harm: VOLATILE(20), size: [0.45, 0.45], round: true, surface: 'metal',
    explodes: { damage: 45, elemental: { fire: 12 }, radius: 2.9, knockback: 5, own: 0.45, ground: CAN_FIRE },
  },
  // Broken, it electrocutes whoever comes close. Destroyed, it explodes.
  powerunit: {
    harm: { health: 170, tolerance: 60, affinity: { ice: 0, electric: 0 } }, size: [1.6, 1.48], surface: 'metal',
    shocks: { below: 0.6, radius: 3.3, every: 0.4, elemental: { electric: 8 }, own: 0.65 },
    explodes: { damage: 160, elemental: { electric: 40 }, radius: 5.6, knockback: 13, own: 0.36 },
  },
  // What closes a street, see src/assets/blockers.ts. The long ones reach across about half of it, from wall to wall.
  trashfire: { size: [10, 4], surface: 'wood', fires: [[-3.4, 1.0, 0.7], [-1.1, 1.5, 0], [1.4, 1.3, 0.6], [3.6, 0.9, 0.2]] },
  roadblock: { size: [10, 5], surface: 'car', beacon: true },
  pileup: { size: [10, 5], surface: 'car' },
  buswreck: { size: [10.5, 3.2], surface: 'car' },
  rubble: { size: [10, 6], surface: 'brick' },
  bodypile: { size: [10, 4.5], surface: 'wood' },
  wirewall: { size: [10, 1.6], surface: 'brick' },
  // For sidewalks, alleys and gaps.
  rubblesmall: { size: [5, 4], surface: 'brick' },
  barricade: { size: [5, 1.8], surface: 'wood' },
  sawhorse: { size: [2.4, 0.7], low: true },
  // For the woods, see src/assets/woods.ts. The forest beside the way fills itself, so these stand in it.
  pine: { size: [0.9, 0.9], round: true, surface: 'wood' },
  firetree: { size: [0.9, 0.9], round: true, surface: 'wood' },
  fallentree: { size: [9, 1.6], surface: 'wood' },
  brushfire: { size: [8, 3], surface: 'wood' },
  boulders: { size: [5, 3.5], surface: 'brick' },
  boulder: { size: [2.2, 1.8], surface: 'brick' },
  thicket: { size: [5, 2.2], surface: 'wood' },
  stump: { size: [1, 1], round: true, low: true },
  log: { size: [4, 0.8], low: true },
  fern: { size: [1, 1], solid: false },
  deadwood: { size: [1.6, 1], solid: false },
  // What is left of the helicopter, see WRECK in rescue.ts.
  heliwreck: { size: [9.4, 3.2], surface: 'metal' },
  helitail: { size: [6, 1.6], surface: 'metal' },
  // For the parking garage, see src/assets/garage.ts.
  pillar: { size: [0.56, 0.56], surface: 'brick' },
  booth: { size: [2.4, 1.7], surface: 'metal' },
  acunit: { size: [2.6, 2], surface: 'metal' },
  // For the poor town, see src/assets/town.ts.
  pickup: { harm: CAR, size: [5.4, 2], surface: 'car' },
  blockcar: { harm: CAR, size: [4.3, 1.9], surface: 'car' },
  camper: { size: [5.5, 2.3], surface: 'metal' },
  utilitypole: { size: [0.4, 0.4], round: true, surface: 'wood' },
  mailbox: { size: [0.4, 0.4], round: true, low: true },
  couch: { harm: WOOD(120, 25), size: [2.1, 0.9], low: true },
  whitegoods: { size: [1.6, 0.8], low: true },
  lpgtank: { size: [3, 1.1], low: true },
  icebox: { size: [2, 0.9], surface: 'metal' },
  swingset: { size: [3.4, 2], low: true },
  guardrail: { size: [4, 0.3], low: true },
  chainlink: { size: [6, 0.2], low: true },
  picketfence: { size: [6, 0.2], low: true },
  woodfence: { size: [6, 0.2], surface: 'wood' },
  shoppingcart: { size: [1, 0.6], low: true },
  dish: { size: [1.2, 1.2], solid: false },
  yardjunk: { size: [2.4, 1.8], solid: false },
  roadsign: { size: [0.3, 0.3], round: true, surface: 'pole' },
  townsign: { size: [4, 0.4], surface: 'wood' },
  billboard: { size: [8, 0.6], surface: 'wood' },
  polesignclub: { size: [0.5, 0.5], round: true, surface: 'pole' },
  polesignburgers: { size: [0.5, 0.5], round: true, surface: 'pole' },
  polesigngas: { size: [0.5, 0.5], round: true, surface: 'pole' },
  // The railway. Track is laid in a row across a road, 6 m to a piece.
  rails: { size: [6, 2.6], solid: false },
  crossbuck: { size: [0.4, 0.4], round: true, surface: 'wood' },
  hopper: { size: [12, 3.1], surface: 'metal' },
  // These close a way through, like the city's.
  semi: { size: [16, 3.2], surface: 'car' },
  coaltruck: { size: [10, 4.5], surface: 'car' },
  polesdown: { size: [10, 2.6], surface: 'wood' },
  // For the sewers, see src/assets/sewer.ts. The first four shut a main tunnel from wall to wall.
  sewercave: { size: [12, 3], surface: 'brick' },
  sewergate: { size: [12, 0.5], surface: 'metal' },
  sewerfat: { size: [12, 3.5], surface: 'flesh' },
  sewerpipes: { size: [12, 2], surface: 'metal' },
  // Filth packed into a nest. Cockroaches keep coming out of it until it is shot to pieces.
  roachnest: {
    harm: { health: 200, tolerance: 40, affinity: { fire: 1.75, ice: 0.75 } }, size: [2, 2], round: true, surface: 'flesh',
    nests: { kind: 'roaches', near: 15, first: 0.8, every: 6, most: 3, xp: 25 },
  },
  sewerpump: { size: [1.6, 1.2], surface: 'metal' },
  toolcart: { size: [1.2, 0.7], low: true },
  sewervalve: { size: [1, 0.8], surface: 'metal' },
  cablereel: { size: [1.2, 1.2], round: true, low: true },
  sewercolumn: { size: [1.1, 1.1], surface: 'brick' },
  railing: { size: [4, 0.2], low: true },
  sewertrash: { size: [2, 1.6], solid: false },
  sewerbones: { size: [1.4, 1], solid: false },
  deadrats: { size: [1.2, 0.8], solid: false },
  hardhat: { size: [0.4, 0.4], solid: false },
  sewercone: { size: [0.5, 0.5], solid: false },
  // On a wall: their spot is on its face, and at 0 they look south.
  sewerladder: { size: [0.8, 0.4], solid: false },
  sewerpipe: { size: [1.4, 0.6], solid: false },
  sewerlamp: { size: [0.5, 0.4], solid: false },
  // Where the level starts and ends: under the hole at the gas station, and a great outlet to the east.
  sewerhole: { size: [5, 5], solid: false },
  sewerout: { size: [12, 2], solid: false },
  // For the city center, see src/assets/city.ts.
  openmanhole: { size: [2, 1.4], solid: false },
  busstop: { size: [4, 1.6], surface: 'metal' },
  newsstand: { size: [3, 2], surface: 'metal' },
  newsbox: { size: [1.7, 0.6], low: true },
  trashcan: { size: [0.7, 0.7], round: true, low: true },
  planter: { size: [2, 1], low: true },
  subway: { size: [5, 2.6], surface: 'metal' },
  adkiosk: { size: [1.3, 0.5], surface: 'metal' },
  steampipe: { size: [0.9, 0.9], round: true, surface: 'metal' },
  trafficlight: { size: [0.36, 0.36], round: true, surface: 'pole' },
  cafeset: { size: [1.8, 1.6], low: true },
  luggage: { size: [1.6, 1.2], solid: false },
  shoppingbags: { size: [1, 0.8], solid: false },
  scaffold: { size: [6, 2], surface: 'pole' },
  hoarding: { size: [6, 0.3], surface: 'wood' },
  mixer: { size: [8, 2.6], surface: 'car' },
  ibeams: { size: [5, 1.4], low: true },
  portaloo: { size: [1.2, 1.2], surface: 'metal' },
  bricks: { size: [1.6, 1.2], low: true },
  cone: { size: [0.5, 0.5], solid: false },
  riotvan: { size: [6, 2.4], surface: 'car', beacon: true },
  floodlight: { size: [1.2, 1.2], surface: 'pole' },
  quarantine: { size: [5, 4], surface: 'wood' },
  crowdfence: { size: [2.4, 0.5], low: true },
  ticketbooth: { size: [2.4, 2], surface: 'metal' },
  newsvan: { harm: CAR, size: [6, 2.4], surface: 'car' },
  // These shut a street.
  taxijam: { size: [10, 5], surface: 'car' },
  scaffoldfall: { size: [10, 5], surface: 'metal' },
  screenfall: { size: [10, 4], surface: 'metal' },
  // For the amusement park, see src/assets/funfair.ts.
  gamebooth: { size: [5, 3], surface: 'wood' },
  foodstand: { size: [4, 2.6], surface: 'wood' },
  shootgallery: { size: [14, 3], surface: 'wood' },
  dollbooth: { size: [6, 3], surface: 'wood' },
  highstriker: { size: [2.4, 2.4], surface: 'pole' },
  ticketkiosk: { size: [2.2, 2.2], round: true, surface: 'wood' },
  smalltent: { size: [5, 5], round: true, surface: 'wood' },
  popcorncart: { size: [2, 1.2], surface: 'metal' },
  prizeheap: { size: [3, 1.4], low: true },
  prizebox: { size: [1.2, 1], low: true },
  clownbin: { size: [0.8, 0.8], round: true, low: true },
  bulbpole: { size: [0.36, 0.36], round: true, surface: 'pole' },
  loudhorn: { size: [0.36, 0.36], round: true, surface: 'pole' },
  crossinglight: { size: [0.36, 0.36], round: true, surface: 'pole' },
  parkbench: { size: [1.9, 0.7], low: true },
  picnicset: { size: [2, 1.8], low: true },
  whitefence: { size: [3, 0.3], low: true },
  teacup: { size: [2.2, 2.2], round: true, low: true },
  fallenhorse: { size: [1.9, 0.8], low: true },
  coastercar: { size: [3, 1.5], low: true },
  bumpercar: { size: [1.9, 1.2], low: true },
  rideswitch: { size: [0.7, 0.5], low: true },
  hauntcoffin: { size: [2.2, 1], low: true },
  hauntstone: { size: [1, 0.4], low: true },
  // These shut a way.
  tentfall: { size: [10, 5], surface: 'wood' },
  toyslide: { size: [10, 5], surface: 'car' },
  swingfall: { size: [10, 5], surface: 'metal' },
  trailerjam: { size: [10, 5], surface: 'metal' },
  // For the zoo, see src/assets/zooworld.ts.
  acacia: { harm: WOOD(300, 50), size: [0.9, 0.9], round: true, surface: 'wood' },
  termites: { size: [1.7, 1.7], round: true, surface: 'brick' },
  safaritruck: { harm: CAR, size: [5.2, 2.1], surface: 'car' },
  haybale: { harm: WOOD(80, 14), size: [1.5, 1.1], low: true },
  haystack: { harm: WOOD(200, 20), size: [3.2, 2.2], surface: 'wood' },
  trough: { size: [2.6, 1], low: true },
  carcass: { size: [2.6, 1.6], low: true },
  zoogenerator: { size: [2.8, 1.5], surface: 'metal' },
  cagebox: { size: [0.5, 0.4], solid: false },
  zoolamp: { size: [0.36, 0.36], round: true, surface: 'pole' },
  zoosign: { size: [0.4, 0.4], round: true, surface: 'wood' },
  zooboard: { size: [2.6, 0.4], surface: 'wood' },
  zookiosk: { size: [3.2, 2.4], surface: 'wood' },
  zoobench: { size: [1.9, 0.7], low: true },
  zoobin: { size: [0.8, 0.8], round: true, low: true },
  stroller: { size: [0.9, 0.7], low: true },
  keepercart: { size: [2.7, 1.4], surface: 'metal' },
  feedbarrow: { size: [1.6, 0.8], low: true },
  zoocrossing: { size: [0.36, 0.36], round: true, surface: 'pole' },
  climbframe: { size: [4.6, 3.2], solid: false },
  tirepile: { size: [1.6, 1.4], low: true },
  glassshards: { size: [1.8, 1.4], solid: false },
  terrarium: { size: [3, 1.3], surface: 'metal' },
  heatlamp: { size: [0.4, 0.4], round: true, surface: 'pole' },
  vineplanter: { size: [2.6, 1.2], low: true },
  birdtree: { size: [1.3, 1.3], round: true, surface: 'wood' },
  birdbath: { size: [3.4, 3.4], round: true, low: true },
  perchpole: { size: [0.4, 0.4], round: true, surface: 'wood' },
  iceberg: { size: [5, 3.4], surface: 'brick' },
  iceblock: { size: [2.2, 1.6], low: true },
  fishcrate: { size: [1.2, 1], low: true },
  // For the docks, see src/assets/docksworld.ts.
  dockstack: { size: [6.1, 2.5], surface: 'metal' },
  dockcrane: { size: [1.6, 1.6], surface: 'metal' },
  floodtower: { size: [0.5, 0.5], round: true, surface: 'pole' },
  forklift: { size: [3, 1.3], surface: 'metal' },
  pallets: { harm: WOOD(90, 18), size: [1.5, 1.2], low: true },
  bollard: { size: [0.6, 0.6], round: true, low: true },
  ropecoil: { size: [1.2, 1.2], solid: false },
  netheap: { size: [2.4, 1.6], low: true },
  crabpots: { size: [2.4, 1.1], surface: 'metal' },
  wreckboat: { harm: WOOD(200, 30), size: [5, 1.9], surface: 'wood' },
  pierpile: { size: [0.6, 0.6], round: true, surface: 'wood' },
  zoojunk: { size: [1.8, 1.2], low: true },
  fishstall: { size: [3.6, 1.4], low: true },
  hangfish: { size: [3, 0.4], surface: 'flesh' },
  catchbox: { size: [1.2, 0.9], low: true },
  dockreel: { size: [1.2, 1.2], round: true, low: true },
  dockcone: { size: [0.5, 0.5], solid: false },
  icebin: { size: [2, 1.3], low: true },
  marketlamp: { size: [0.3, 0.3], round: true, surface: 'pole' },
  // A great broken trap. Crabs keep crawling out of it until it is shot to pieces.
  crabtrap: {
    harm: { health: 170, tolerance: 40, affinity: { ice: 0.5, electric: 1.5 } }, size: [2, 2], round: true, surface: 'metal',
    nests: { kind: 'crab', near: 13, first: 0.6, every: 3.2, most: 5, xp: 25 },
  },
} satisfies Record<string, PropDef>;

export type PropId = keyof typeof PROPS;
export type ExplosiveId = 'barrel' | 'propane' | 'fueldrum' | 'powerunit' | 'gascan';
export const explosive = (id: PropId): Explosive | undefined => (PROPS[id] as PropDef).explodes;
export const nesting = (id: PropId): Nests | undefined => (PROPS[id] as PropDef).nests;
export const shocking = (id: PropId): Shocks | undefined => (PROPS[id] as PropDef).shocks;
