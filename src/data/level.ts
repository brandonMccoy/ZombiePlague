import type { Facing, TownId } from './town';
import type { Plaza } from './anchor';
import type { Roof } from './attendant';
import type { CityId } from './city';
import type { FairId, Partition } from './funfair';
import type { Lot } from './hauler';
import type { Local } from './locals';
import type { PlacedItem } from './pickups';
import type { Station } from './pumper';
import type { PropId } from './props';
import type { Den } from './ratking';
import type { BigTop } from './ringmaster';
import type { Pier } from './pier';
import type { Rink } from './rink';
import type { ThrowableId } from './throwables';
import type { WeaponId } from './weapons';
import type { Woods } from './woods';
import type { ZombieId } from './zombies';

/**
 * Zombie Waves is played here: one city block around a crossroads. +x is right on screen, +z is toward the camera.
 * All positions are in metres, rotations in degrees.
 */
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface BuildingDef extends Rect { h: number; color: number; sign?: string; trim?: number; /** One of the town's, see town() in town.ts, which fills in all three. */ look?: TownId | CityId | FairId; facing?: Facing; paint?: number }
/** `highway`: three lanes one way, 16.8 m wide, like the bridge. `country`: cracked and patched, with a gravel shoulder and no kerb. Left out, it is a street of the city. */
export interface Road extends Rect { kind?: 'highway' | 'country' }
export interface PropPlacement { prop: PropId; x: number; z: number; rot?: number }

/** Something painted on a floor. `turn` is in degrees, and 0 reads the right way up on screen. */
export type FloorPaint = { x: number; z: number; w: number; d: number; tone: 'white' | 'yellow'; turn?: number } | { word: string; x: number; z: number; size: number; tone: 'white' | 'yellow'; turn?: number };
/** A floor of a building, `y` metres up. */
export interface Deck extends Rect { y: number; /** Shown as the player sets foot on it. */ name: string; /** Under the sky, so it rains there. */ open?: true; paint: FloorPaint[] }
/**
 * A slope between two floors. It climbs from `y1` at its `z1` end to `y0` at its `z0` end.
 *
 * Every ramp is listed twice, once on each of its floors: rising from the lower one, and coming up through an opening in the upper one.
 * `copy` is how many metres east the other one lies, and below zero for the upper one. Halfway up the player goes from one to the other
 * with everything on the ramp, see World.changeFloors, so it looks and plays like a single ramp.
 */
export interface Ramp extends Rect { y0: number; y1: number; copy: number }
/**
 * The floors of one building, with the street round it. The rules know no height, so floors that stand on top of each other lie side by
 * side on the map, `pitch` metres apart from west to east, each with the same streets round it. The first starts at the west end of the bounds.
 */
export interface Storeys {
  decks: Deck[];
  ramps: Ramp[];
  /** A whole number of metres. */
  pitch: number;
  /** Low walls keep bodies out of these. Bullets fly over the edge and are gone. */
  drops: Rect[];
  /** Low walls round the openings in a floor and along the foot of a ramp. */
  rails: Rect[];
  /** Where a ramp stands too tall to shoot across. */
  sides: Rect[];
  /** Concrete walls standing on a floor, `h` metres tall. Bullets pass over those lower than 1.3 m. */
  walls: (Rect & { h: number })[];
  /** Lights on the pillars: where, which way they face in degrees, and whether they are failing. */
  lights: { x: number; z: number; turn: number; failing?: true }[];
  /** Down on the street, only to be looked at. */
  below: PropPlacement[];
}

/** What beats a level: getting to a place. A boss will be another kind of goal here. `waves` never ends. */
export type Goal = { waves: true } | { reach: Rect; /** What the place is called, as in "Reach the parking lot". */ name: string; /** Marked with lights on the ground and a sign, if nothing else shows where it is. The way in runs from +x to -x between `z0` and `z1`. */ gate?: { x: number; z0: number; z1: number; sign: string; /** Entered from the west instead. */ east?: true } }

/**
 * Tunnels under the town. Only what is listed here can be walked on, and everything else is earth behind brick walls, see src/assets/sewer.ts.
 * All on whole metres, with 3 m of earth or more between two tunnels that do not meet.
 */
export interface Sewer {
  /** Where they touch or overlap they are one. */
  tunnels: Rect[];
  /** Filthy water, ankle deep. It only looks deeper, and slows nobody down. */
  channels: Rect[];
  /** Grates in the street above, which let some light in. */
  grates?: { x: number; z: number }[];
}

/** Files of models in src/assets/models that only some levels need. */
export type SceneryId = 'forest' | 'bridge' | 'town' | 'sewer' | 'midtown' | 'funfair' | 'towncars' | 'cityvans' | 'pumps' | 'citygear' | 'zoo' | 'docks';

export interface LevelDef {
  goal: Goal;
  /** A boss waits at the end, on a bridge that starts at this spot and runs along +x. Its death beats the level. */
  boss?: { name: string; x: number; z: number };
  /** A boss drops into this lot at the end. Its death beats the level, and opens the way out. */
  lot?: Lot;
  /** A man on duty up here turns into a boss at the end. Its death beats the level, and opens the stairs down. */
  roof?: Roof;
  /** A man comes out of the store of this gas station at the end. His death beats the level, and opens a way into the sewer. */
  station?: Station;
  /** Hundreds of rats tie themselves together in this round chamber at the end. Their death beats the level, and a ladder comes down. */
  den?: Den;
  /** The plaza of a news network, where its anchor waits at the end. His death beats the level, and opens the back gate. */
  plaza?: Plaza;
  /** The big top, where the Ringmaster waits at the end. His death beats the level. */
  ring?: BigTop;
  /** The frozen pool of the polar bear at the end. His death beats the level. */
  rink?: Rink;
  /** The pier across the river, where the Captain waits for the boat. His death beats the level, and his crane falls to be the way ashore. */
  pier?: Pier;
  /** Starts with the player climbing out of a manhole and a look up at the news, see OPENING in midtown.ts. */
  opening?: true;
  /** Where somebody falls off a building as the player comes within `near` metres of the spot. */
  jumpers?: { x: number; z: number; near: number }[];
  /** Where the camera stands back farther than usual, so that what comes from far off is seen in time. Metres. */
  wide?: (Rect & { distance: number })[];
  /** Metres at which the placed zombies appear, for levels too long to have them all about at once. Left out, they are there from the start. */
  wake?: number;
  /** The street sends as many zombies as it would after this many seconds. For later levels. */
  headStart?: number;
  /** Zombies the street never sends here. */
  without?: readonly ZombieId[];
  /** Kinds it sends here more often than anywhere else, added to their weights. See DIRECTOR. */
  sends?: Partial<Record<ZombieId, number>>;
  /** The film that follows the death of the boss. */
  finale?: 'escape';
  /** The rides of the amusement park run here, see park.ts. */
  fair?: true;
  /** The gear of the zoo runs here, see zoogear.ts. */
  zoo?: true;
  /** The gear of the docks runs here: loads on cranes, shut containers, and a boat that sails, see docksgear.ts. */
  docks?: true;
  /** What of the open water is within the map. It keeps bodies out, and bullets fly over it. */
  water?: Rect[];
  /** Contortionists folded up in a box or a bin that stands at this spot. They come out as the player gets this near. */
  boxed?: { x: number; z: number; near: number }[];
  /** Mirrors a double steps out of: where the glass is, which way it looks in degrees, and whether its reflection hangs back first. */
  doubles?: { x: number; z: number; facing: number; near: number; late?: true }[];
  /** Things that something large runs over in the end, so each is drawn by itself. */
  breaks?: PropPlacement[];
  bounds: Rect;
  start: { x: number; z: number; facing: number };
  roads: Road[];
  sidewalks: Rect[];
  /** `plain` has no parking bays painted on it. */
  lots: (Rect & { plain?: true })[];
  parks: Rect[];
  /** Gravel and mud: driveways, a trailer park, the edge of a railway. */
  gravel?: Rect[];
  /** Wooded hillside. Neither bodies nor bullets get in. */
  wild?: Rect[];
  buildings: BuildingDef[];
  storeys?: Storeys;
  woods?: Woods;
  sewer?: Sewer;
  /** What the walkers and runners did for a living, where it shows. */
  crew?: 'town' | 'sewer' | 'city' | 'park' | 'zoo' | 'docks';
  /** Which of the dead in LOCALS are here, where it is not those of every street. Each has pictures of its own to read, so not all of them everywhere. */
  locals?: readonly Local[];
  /** Walls inside of the haunted house and the fun house. */
  partitions?: Partition[];
  props: PropPlacement[];
  /** The guns that can be found by now, see src/data/levels.ts. One the player has gives way to supplies. */
  weapons: { weapon: WeaponId; x: number; z: number }[];
  /** More places worth the way, such as the ends of dead ends. Ammo or a medkit lies there, whichever is farther from the next one of its kind. */
  caches?: { x: number; z: number }[];
  throwables: { throwable: ThrowableId; x: number; z: number }[];
  items: { item: PlacedItem; x: number; z: number }[];
  zombies: { zombie: ZombieId; x: number; z: number; /** Which way it looks, in degrees. Left out, any way. */ facing?: number }[];
  spawns: { x: number; z: number }[];
}

export const within = (r: Rect, x: number, z: number): boolean => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
/** What of `all` is not open, as few rectangles as it takes. */
export function shutIn(open: readonly Rect[], all: Rect): Rect[] {
  const cuts = (from: number, to: number, list: number[]) => [...new Set([from, to, ...list.filter((v) => v > from && v < to)])].sort((a, b) => a - b);
  const zs = cuts(all.z0, all.z1, open.flatMap((o) => [o.z0, o.z1])), out: Rect[] = [];
  for (let i = 1; i < zs.length; i++) {
    const [z0, z1] = [zs[i - 1], zs[i]], here = open.filter((o) => o.z0 < z1 && o.z1 > z0).sort((a, b) => a.x0 - b.x0);
    let x = all.x0;
    for (const o of [...here, { x0: all.x1, x1: all.x1 }]) {
      const x1 = Math.min(o.x0, all.x1);
      if (x1 - x > 0.01) {
        const above = out.find((w) => w.z1 === z0 && w.x0 === x && w.x1 === x1);
        if (above) above.z1 = z1; else out.push({ x0: x, z0, x1, z1 });
      }
      x = Math.max(x, o.x1);
    }
  }
  return out;
}
/** What is left of a rectangle round a hole in it. */
export function around(r: Rect, hole?: Rect): Rect[] {
  if (!hole) return [r];
  const all = [{ ...r, x1: hole.x0 }, { ...r, x0: hole.x1 }, { ...r, x0: hole.x0, x1: hole.x1, z1: hole.z0 }, { ...r, x0: hole.x0, x1: hole.x1, z0: hole.z1 }];
  return all.filter((o) => o.x1 - o.x0 > 0.01 && o.z1 - o.z0 > 0.01);
}
/** Which floor of the building a spot is on or beside, 0 for the lowest. */
export const floorOf = ({ storeys, bounds }: LevelDef, x: number): number => (storeys ? Math.floor((x - bounds.x0) / storeys.pitch) : 0);

/** Metres a floor or ramp lies above the street, or null where there is none. */
export function heightAt({ storeys }: LevelDef, x: number, z: number): number | null {
  if (!storeys) return null;
  for (const r of storeys.ramps) if (within(r, x, z)) return r.y0 + ((z - r.z0) / (r.z1 - r.z0)) * (r.y1 - r.y0);
  for (const d of storeys.decks) if (within(d, x, z)) return d.y;
  return null;
}
/** How steep the ground is: metres gained for each metre south. */
export const slopeAt = ({ storeys }: LevelDef, x: number, z: number): number => { const r = storeys?.ramps.find((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); return r ? (r.y1 - r.y0) / (r.z1 - r.z0) : 0; };
/** Like `heightAt`, but past the edge of a floor it stays level with the nearest one. The street is at 0. */
export function footingAt(level: LevelDef, x: number, z: number): number {
  const { storeys } = level, here = heightAt(level, x, z);
  if (here !== null || !storeys) return here ?? 0;
  let least = Infinity, near = { x, z };
  for (const r of [...storeys.decks, ...storeys.ramps]) {
    const at = { x: Math.min(r.x1, Math.max(r.x0, x)), z: Math.min(r.z1, Math.max(r.z0, z)) }, d = Math.hypot(at.x - x, at.z - z);
    if (d < least) { least = d; near = at; }
  }
  const y = heightAt(level, near.x, near.z)!;
  // Beside the lowest floor there is only the street.
  return y > 0.5 ? y : 0;
}
/** The floor the player is on, if it is one. */
export const deckAt = ({ storeys }: LevelDef, x: number, z: number): Deck | undefined => storeys?.decks.find((d) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1);

export const b = (x0: number, z0: number, x1: number, z1: number, h: number, color: number, sign?: string, trim?: number): BuildingDef =>
  ({ x0, z0, x1, z1, h, color, sign, trim });
export const p = (prop: PropId, x: number, z: number, rot = 0): PropPlacement => ({ prop, x, z, rot });

export const LEVEL: LevelDef = {
  goal: { waves: true },
  bounds: { x0: -62, z0: -46, x1: 62, z1: 46 },
  start: { x: -52, z: 2, facing: 90 },

  roads: [
    { x0: -70, z0: -6, x1: 70, z1: 6 },
    { x0: -5, z0: -54, x1: 5, z1: 54 },
  ],
  sidewalks: [
    { x0: -70, z0: -10, x1: 70, z1: -6 },
    { x0: -70, z0: 6, x1: 70, z1: 10 },
    { x0: -9, z0: -54, x1: -5, z1: 54 },
    { x0: 5, z0: -54, x1: 9, z1: 54 },
  ],
  lots: [{ x0: 44, z0: 12, x1: 62, z1: 34 }],
  parks: [{ x0: -44, z0: 11, x1: -10, z1: 46 }],

  buildings: [
    // North side of the main street, left to right.
    b(-62, -23, -47, -10, 11, 0x8a5a48, 'HOTEL', 0xd8a13c),
    b(-44, -23, -29, -10, 8, 0x6f7a80, 'PHARMACY', 0x4fbf6b),
    b(-26, -23, -9.5, -10, 14, 0x9a7b5c, 'DINER', 0xd8503c),
    b(9.5, -23, 24, -10, 12, 0x7b4a42, 'POLICE', 0x4a86d8),
    b(27, -23, 43, -10, 9, 0x8c8571, 'LIQUOR', 0xc85ab0),
    b(46, -23, 62, -10, 15, 0x5f6b74, 'BANK', 0xd8b84a),
    // Behind them, across the back lane.
    b(-62, -46, -29, -26, 10, 0x6b5f58),
    b(-26, -46, -9.5, -26, 13, 0x7d6a58),
    b(9.5, -46, 24, -26, 10, 0x66707a),
    b(27, -46, 62, -26, 12, 0x75604f),
    // South side is low so it does not hide the street.
    b(-62, 12.5, -47, 27, 3.6, 0x7f6652),
    b(-62, 30, -47, 46, 4, 0x5e666c),
    b(9.5, 12.5, 25, 26, 3.4, 0x86604c),
    b(28, 12.5, 41.5, 26, 3.8, 0x6c7466),
    b(9.5, 29, 41.5, 46, 4, 0x74675c),
    b(44, 36, 62, 46, 4, 0x666a72),
  ],

  props: [
    // West end barricade.
    p('bus', -60.4, 0, 88), p('container', -60.2, 7.2, 90), p('container', -60.2, -7.2, 90),
    // First stretch.
    p('sedan', -44, -3.6, 8), p('taxi', -38.5, 3.2, -24), p('burntcar', -30, -1.2, 70),
    p('barrier', -34, 5.2), p('dumpster', -46.3, -13, 90), p('crate', -28.4, -12),
    p('sedan', -20, 4.2, 4), p('trash', -40, -8.4), p('trash', -23, 7.8),
    // Crossroads checkpoint.
    p('police', -3.2, -9, 100), p('police', 3.6, -11.5, 65),
    p('barrier', -8.2, -3.4, 90), p('barrier', -8.2, 0.2, 86), p('barrier', 8, 2.6, 92), p('barrier', 8.2, -1.2, 88),
    p('sandbags', -1.8, -14.6), p('sandbags', 1, -14.8, 4), p('ambulance', -4, 12.5, 78),
    p('firebarrel', 6.6, -8), p('firebarrel', -6.7, 8.2),
    // North street and its barricade.
    p('taxi', 2.6, -24, 96), p('burntcar', -2.4, -33, 60),
    p('container', -4.6, -44.6), p('container', 2, -44.4, 4), p('container', 7.2, -44.8),
    p('trash', -7.6, -20), p('dumpster', 24.7, -21.4, 90),
    // South street and its barricade.
    p('sedan', 2.8, 24, 84), p('burntcar', -2.8, 33, 110), p('barrier', 3.6, 14.5, 20),
    p('container', -5, 44.6), p('container', 1.4, 44.4, -4), p('container', 7.2, 44.8),
    // Second stretch.
    p('sedan', 17, -3.8, -6), p('burntcar', 25, 2.4, 32), p('taxi', 35, -3, 12),
    p('ambulance', 43, 3.4, -14), p('barrier', 30, -5.2, 6), p('barrier', 21, 5.4, -4),
    p('police', 52, -2.4, -40), p('sandbags', 49.4, 3.8, 75), p('sandbags', 49, -5, 100),
    p('dumpster', 43.7, -21, 90), p('trash', 32, 7.8), p('trash', 47.4, -8.2), p('firebarrel', 54, 6.8),
    // East end barricade.
    p('bus', 60.4, 0, 92), p('container', 60.2, 7.2, 90), p('container', 60.2, -7.2, 90),
    // Parking lot.
    p('sedan', 48, 17, 90), p('burntcar', 52, 17.4, 88), p('sedan', 58, 16.8, 92),
    p('taxi', 48, 28, 90), p('sedan', 55, 28.4, 86), p('crate', 59.8, 33), p('crate', 58.4, 33.2, 20),
    // Park.
    p('fence', -40.5, 11), p('fence', -34, 11), p('fence', -20, 11), p('fence', -13.6, 11),
    p('tree', -39, 16), p('tree', -31.5, 21), p('tree', -40, 28), p('tree', -22, 17), p('tree', -14.5, 22),
    p('tree', -17, 33), p('tree', -28, 36), p('tree', -37, 40), p('tree', -13.5, 41),
    p('bench', -30, 14.4), p('bench', -24, 26, 90), p('bench', -34, 30), p('firebarrel', -27.4, 29),
    // Lamps, turned to lean over the road, and hydrants.
    p('lamp', -49, -7), p('lamp', -33, 7, 180), p('lamp', -16, -7), p('lamp', 14, 7, 180), p('lamp', 31, -7), p('lamp', 47, 7, 180),
    p('lamp', -6, -28, 90), p('lamp', 6, -38, -90), p('lamp', 6, 18, -90), p('lamp', -6, 30, 90),
    p('hydrant', -42, 7), p('hydrant', 11, -7), p('hydrant', 39, 7), p('bench', -20, -9.2), p('bench', 36, -9.2),
    // What explodes, mostly where a crowd gathers. None stands near the start.
    p('barrel', -34.4, -6.6), p('fueldrum', -26.6, 1.2), p('barrel', -25.9, 1.7), p('propane', -23.8, -8.8), p('barrel', -17.2, 4.6),
    p('fueldrum', -7.9, -5.7), p('propane', 3.1, -14.9), p('barrel', 7.6, 4.6),
    p('fueldrum', -4.3, -30.4), p('barrel', 4.6, -26.8), p('propane', 8.4, -33.6),
    p('barrel', -4.4, 19.6), p('fueldrum', 4.4, 27.3), p('propane', -7.8, 27),
    p('fueldrum', 21.8, 2.8), p('barrel', 28.4, -4.7), p('propane', 30.4, 9.2), p('barrel', 45.6, -2.1), p('barrel', 46.1, -1.5), p('fueldrum', 53.6, 1.4),
    p('fueldrum', 51.4, 26.6), p('barrel', 59.2, 20.6), p('propane', 46.4, 22),
    p('propane', -34.6, 27.4), p('fueldrum', -25.2, 31.4), p('barrel', -17.5, 27),
    // Power units, their backs to the wall.
    p('powerunit', -38.4, -9.15), p('powerunit', 14.4, -9.15), p('powerunit', 42, -9.15), p('powerunit', -8.65, -18, 90), p('powerunit', 8.65, 22, -90),
  ],

  // The waves put them in places of their own choosing.
  weapons: [],
  throwables: [
    { throwable: 'frag', x: -47, z: 2 }, { throwable: 'molotov', x: -43, z: -1.5 }, { throwable: 'ice', x: -41.5, z: 1.5 },
    { throwable: 'frag', x: 3.4, z: -20 }, { throwable: 'molotov', x: 27, z: 8.2 }, { throwable: 'ice', x: 3, z: 20.5 },
    { throwable: 'frag', x: 52, z: 30 }, { throwable: 'molotov', x: -36, z: 18 }, { throwable: 'ice', x: 40, z: -8.2 },
  ],
  items: [
    { item: 'medkit', x: -36.5, z: -8.4 },
    { item: 'ammo', x: -14, z: 8 },
    { item: 'medkit', x: -7.2, z: 13 },
    { item: 'armor', x: 16.5, z: -8.2 },
    { item: 'ammo', x: 7, z: -30 },
    { item: 'ammo', x: 34, z: 8.2 },
    { item: 'medkit', x: 46, z: 6 },
    { item: 'medkit', x: 58, z: 24 },
    { item: 'ammo', x: 50.5, z: 23 },
    { item: 'armor', x: -36, z: 34 },
    { item: 'medkit', x: 0, z: 40 },
    { item: 'ammo', x: -45.5, z: -20 },
  ],

  // They come in waves.
  zombies: [],

  spawns: [
    { x: -45.5, z: -24.5 }, { x: -27.5, z: -21 }, { x: 25.5, z: -24.5 }, { x: 44.5, z: -24.5 },
    { x: -57, z: 2 }, { x: 57, z: 3 }, { x: 0, z: -41 }, { x: 0, z: 42 }, { x: -45.5, z: 20 },
    { x: 26.5, z: 20 }, { x: 42.8, z: 32 }, { x: -20, z: 43 }, { x: -58, z: -24.5 }, { x: 58, z: -24.5 }, { x: 30, z: 27.5 },
  ],
};

/** The name of the boss at the end of a level, if it has one. */
export const bossName = (level: LevelDef): string | undefined => level.boss?.name ?? level.lot?.name ?? level.roof?.name ?? level.station?.name ?? level.den?.name ?? level.plaza?.name ?? level.ring?.name ?? level.rink?.name ?? level.pier?.name;
/** Whether a boss waits at the end of a level. */
export const hasBoss = (level: LevelDef): boolean => bossName(level) !== undefined;
