import type { LevelDef } from './level';
import { FIRST_FOUND, LEVELS, type LevelEntry } from './levels';
import type { Save } from './save';
import { WEAPON_ORDER, WEAPONS, type WeaponId } from './weapons';
import { DIRECTOR, KNOCKED_DOWN, ZOMBIES, type ZombieDef, type ZombieId } from './zombies';

/**
 * What the gallery shows, and from when on. Nearly all of it is worked out from the levels, so a new level brings its dead and its music
 * along. A new boss needs a line in BOSSES. `npm test` names whatever is missing.
 */

/** What a boss is fought in. A level that has the thing has the boss. */
export const BOSSES = {
  hauler: 'lot', attendant: 'roof', colossus: 'boss', pumper: 'station', ratking: 'den', anchor: 'plaza', ringmaster: 'ring', elephant: 'ring', polar: 'rink', captain: 'pier',
} as const satisfies Partial<Record<ZombieId, keyof LevelDef>>;
export type BossId = keyof typeof BOSSES;
/** Pieces of a boss, and things that only count as zombies because they can be shot. */
export const PARTS: readonly ZombieId[] = ['ratmass', 'rattail', 'newsgear', 'ringgear'];
/** Those that no level lists, as something in it lets them out: nests, mirrors, crates, the crowd. By who else walks about there. */
const HIDDEN: Partial<Record<ZombieId, NonNullable<LevelDef['crew']>>> = { roaches: 'sewer', jumper: 'city', double: 'park', folded: 'park', lion: 'zoo', crab: 'docks', diver: 'docks' };
/** Those that come out of another one, and which. */
const BORN: Partial<Record<ZombieId, ZombieId>> = { crawler: 'matron', clown: 'clowncar' };

export const isBoss = (kind: ZombieId): kind is BossId => kind in BOSSES;
/** Those the street sends in any level and in the wave mode. */
const everywhere = (kind: ZombieId): boolean => { const { base, perMinute } = DIRECTOR.weights[kind]; return base + perMinute > 0; };

/** Whether one of them can be met in a level. */
export function livesIn({ def }: LevelEntry, kind: ZombieId): boolean {
  if (isBoss(kind)) return !!def[BOSSES[kind]];
  const mother = BORN[kind];
  return everywhere(kind) || def.zombies.some((z) => z.zombie === kind) || !!(def.sends as Partial<Record<ZombieId, number>> | undefined)?.[kind]
    || (!!def.crew && HIDDEN[kind] === def.crew) || (!!mother && !def.zombies.some((z) => z.zombie === kind) && (everywhere(mother) || def.zombies.some((z) => z.zombie === mother)));
}

/** A level is open to the gallery once the player got into it: it is the first, or the one before it is beaten. */
export function visited(save: Pick<Save, 'beaten' | 'bosses'>, id: string, levels = LEVELS): boolean {
  const i = levels.findIndex((l) => l.id === id);
  return i === 0 || save.beaten.includes(id) || !!save.bosses[id] || (i > 0 && save.beaten.includes(levels[i - 1].id));
}
/** Its boss has been met. */
export const metBoss = (save: Pick<Save, 'beaten' | 'bosses'>, id: string): boolean => save.beaten.includes(id) || !!save.bosses[id];

export type Crew = NonNullable<LevelDef['crew']>;
export interface Exhibit {
  id: 'player' | ZombieId; name: string; group: 'player' | 'dead' | 'boss';
  /** The first level it is in. Those that are everywhere have none. */
  home: LevelEntry | null;
  open: boolean;
  /** What its kind wears in some levels, besides what it wears in the street. Only of levels that are open. */
  crews: { crew: Crew; level: LevelEntry }[];
}

/** Kinds that look different from level to level. */
const DRESSED: readonly ZombieId[] = ['walker', 'runner', 'brute', 'dog'];

/** Everybody, in the order they are met. */
export function cast(save: Pick<Save, 'beaten' | 'bosses'>, all = false): Exhibit[] {
  const kinds = (Object.keys(ZOMBIES) as ZombieId[]).filter((k) => !PARTS.includes(k));
  const exhibits = kinds.map((id): Exhibit => {
    const boss = isBoss(id), home = everywhere(id) || (BORN[id] && everywhere(BORN[id])) ? null : LEVELS.find((l) => livesIn(l, id)) ?? null;
    return {
      id, name: ZOMBIES[id].name, group: boss ? 'boss' : 'dead', home, open: all || !home || (boss ? metBoss(save, home.id) : visited(save, home.id)),
      crews: DRESSED.includes(id) ? LEVELS.filter((l, i) => l.def.crew && (id !== 'dog' || l.def.crew === 'city') && (all || visited(save, l.id)) && (l.def.crew !== 'town' || (id !== 'runner' && LEVELS.findIndex((o) => o.def.crew === 'town') === i))).map((level) => ({ crew: level.def.crew!, level })) : [],
    };
  });
  const at = (e: Exhibit) => (e.home ? LEVELS.indexOf(e.home) + 1 : 0);
  exhibits.sort((a, b) => Number(a.group === 'boss') - Number(b.group === 'boss') || at(a) - at(b));
  return [{ id: 'player', name: 'The Survivor', group: 'player', home: null, open: true, crews: [] }, ...exhibits];
}

/** Guns the player can be seen with. */
export const guns = (save: Pick<Save, 'beaten' | 'bosses'>, all = false): { id: WeaponId; name: string }[] =>
  WEAPON_ORDER.filter((id) => { const first = FIRST_FOUND[id]; return all || !first || visited(save, first); }).map((id) => ({ id, name: WEAPONS[id].name }));

/** What one of the dead can be seen doing. `state` is one of the game's own, see ZombieState. */
export interface Move { name: string; /** Played one after the other and then again: how long each lasts, and how fast it goes along meanwhile. */ steps: readonly { state: string; seconds: number; speed?: number; charging?: boolean; height?: readonly [number, number] }[]; dies?: true }

const IDLE = 0.9;
/** The moves of a kind, from the numbers it fights with. */
export function movesOf(kind: ZombieId): Move[] {
  const def: ZombieDef = ZOMBIES[kind], { speed, windup, recover } = def, still: Move = { name: 'Stand', steps: [{ state: 'idle', seconds: 60 }] };
  const walk: Move = { name: speed > 3.2 ? 'Run' : 'Walk', steps: [{ state: 'chase', seconds: 60, speed }] }, die: Move = { name: 'Die', steps: [], dies: true };
  const strike = (name: string, middle: Move['steps'][number][] = [], charging = false): Move => ({ name, steps: [{ state: 'windup', seconds: windup, charging }, ...middle, { state: 'recover', seconds: recover }, { state: 'idle', seconds: IDLE }] });
  switch (kind) {
    case 'roaches': return [{ ...still, name: 'Swarm' }, { ...walk, name: 'Scurry' }, die];
    case 'glutton': return [still, strike('Attack'), die];
    case 'clowncar': return [still, { name: 'Drive', steps: [{ state: 'chase', seconds: 60, speed: 6 }] }, { name: 'Clowns climb out', steps: [{ state: 'recover', seconds: 2.6 }, { state: 'idle', seconds: 1.2 }] }];
    case 'lion': return [still, { name: 'Walk', steps: [{ state: 'chase', seconds: 60, speed: 1.6 }] }, walk, strike('Swipe'), strike('Leap', [{ state: 'leap', seconds: 0.55, speed: 9, charging: true }], true), { name: 'Roar', steps: [{ state: 'roar', seconds: 1.8 }, { state: 'idle', seconds: 1.4 }] }];
    case 'hyena': return [still, walk, strike('Leap', [{ state: 'leap', seconds: 0.35, speed: 8 }]), die];
    case 'chimp': return [still, walk, strike('Attack'), die];
    case 'rhino': return [still, walk, strike('Charge', [{ state: 'charge', seconds: 2, speed: 8 }], true), { name: 'Dazed', steps: [{ state: 'stunned', seconds: 60 }] }, die];
    case 'python': return [still, { ...walk, name: 'Slither' }, strike('Strike', [{ state: 'strike', seconds: 0.3 }]), die];
    case 'vulture': return [still, { name: 'Fly', steps: [{ state: 'circle', seconds: 60, speed: 5, height: [0.3, 0.3] }] }, { name: 'Dive', steps: [{ state: 'circle', seconds: 1.6, speed: 5, height: [0.6, 0.6] }, { state: 'dive', seconds: 0.7, speed: 8, height: [0.6, 0.05] }, { state: 'rise', seconds: 1.2, speed: 5, height: [0.05, 0.6] }] }, die];
    case 'penguin': return [still, { ...walk, name: 'Waddle' }, strike('Slide', [{ state: 'charge', seconds: 1.1, speed: 6 }], true), die];
    case 'bloater': case 'matron': return [still, walk, { name: 'About to burst', steps: [{ state: 'windup', seconds: windup }, { state: 'idle', seconds: 1.4 }] }];
    case 'gator': case 'dog': case 'rat': case 'double': case 'folded': return [still, walk, strike('Leap', [{ state: 'leap', seconds: def.leaps?.seconds ?? 0.35, speed: def.leaps?.speed ?? 7 }]), die];
    case 'deer': return [still, walk, strike('Charge', [{ state: 'charge', seconds: 1.4, speed: 9 }]), die];
    case 'crab': return [still, { ...walk, name: 'Scuttle' }, strike('Attack'), die];
    case 'fishmonger': return [still, walk, strike('Throw a cleaver'), { name: 'Run with the hook', steps: [{ state: 'charge', seconds: 60, speed: 6 }] }, die];
    case 'courier': return [still, { ...walk, name: 'Ride' }, die];
    case 'mascot': return [still, walk, die];
    case 'tarman': return [still, { ...walk, name: 'Stalk' }, strike('Attack'), { name: 'Drop to a knee', steps: [{ state: 'kneel', seconds: def.kneels!.seconds + def.kneels!.rises }, { state: 'idle', seconds: IDLE }] }];
    case 'cackler': return [{ ...still, name: 'Hover and laugh' }, { ...walk, name: 'Fly' }, strike('Attack'), { name: 'Swoop', steps: [{ state: 'windup', seconds: def.charges!.windup, charging: true }, { state: 'charge', seconds: 1.2, speed: def.charges!.speed }, { state: 'recover', seconds: def.charges!.recover }, { state: 'idle', seconds: IDLE }] }, die];
    case 'crawler': return [still, { ...walk, name: 'Crawl' }, strike('Attack'), die];
    // Knocked over, they would let go of what they carry.
    case 'riot': case 'vendor': case 'strongman': case 'stilts': case 'balloons': return [still, walk, strike('Attack'), die];
    default: return [still, walk, strike('Attack'), { name: 'Knocked down', steps: [{ state: 'down', seconds: KNOCKED_DOWN }, { state: 'idle', seconds: IDLE }] }, die];
  }
}

/** A picture's name on the disk as a title: "02 burning_woods-sketch.png" becomes "Burning woods sketch". */
export function titleOf(path: string): string {
  const plain = path.slice(path.lastIndexOf('/') + 1).replace(/\.\w+$/, ''), words = plain.replace(/^\d+[\s._-]+/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || plain;
  return words[0].toUpperCase() + words.slice(1);
}
