import { ANCHOR_SCENE } from '../data/anchor';
import { RAT_SCENE } from '../data/ratking';
import { RING_SCENE } from '../data/ringmaster';
import { BEAR_SCENE } from '../data/polar';
import { CAPTAIN_SCENE } from '../data/captain';
import { within, type LevelDef } from '../data/level';
import { LEVELS } from '../data/levels';
import type { ZombieId } from '../data/zombies';
import type { World } from '../sim/world';
import { open } from '../assets/packs';

/** Composed by the scripts called music in art. `menu` is a piece of its own, `boss` is the Colossus, `hauler` the Long Hauler, `attendant` the one on the garage roof, `pumper` the one at the gas station, `ratking` the one in the sewers, `anchor` the one of the news, `ringmaster` the one in the big top, `wheel` the Ferris wheel that comes loose, `lion` the one that hunts the player through the zoo, `captain` the giant of the docks, `polar` the bear at the end of it, `tent` and `rescue` belong to films that play them themselves, and the others are the layers of a level's music, see SCORES. */
const files = import.meta.glob<string>('../assets/sounds/music/*.ogg', { query: '?url&pack', import: 'default', eager: true });

/** `play` follows the fight, `held` is a pause or a choice of cards, `quiet` is the end, `menu` is the main menu with its own piece, `off` is silence. */
export type Mood = 'play' | 'held' | 'quiet' | 'menu' | 'off';
export const LAYERS = ['calm', 'tension', 'fight'] as const;
export type Layer = (typeof LAYERS)[number];

/** The layers hold nothing above this rate can carry, and a lower rate takes less memory. */
const RATE = 32000;
/** Seconds: where the loop starts in the file, and how long the first pieces are. See WRAP in art/music.py. */
const LEAD = 0.25, LOOP = 120;

/** The music of a level: what its files begin with, and the seconds of the whole, of one bar and of one verse. */
export interface Score { files: string; loop: number; bar: number; verse: number }
/** For the first level, the waves and any level without its own. */
export const STREET: Score = { files: '', loop: LOOP, bar: 2.5, verse: 40 };
/** By the `id` of a level, from art/level_music.py. */
export const SCORES: Record<string, Score> = {
  garage: { files: 'garage-', loop: 96, bar: 2, verse: 32 },
  forest: { files: 'forest-', loop: 96, bar: 3, verse: 48 },
  town: { files: 'town-', loop: 96, bar: 2.4, verse: 19.2 },
  sewer: { files: 'sewer-', loop: 96, bar: 8 / 3, verse: 32 },
  city: { files: 'city-', loop: 96, bar: 1.5, verse: 24 },
  park: { files: 'park-', loop: 96, bar: 1.5, verse: 24 },
  zoo: { files: 'zoo-', loop: 96, bar: 2, verse: 32 },
  docks: { files: 'docks-', loop: 96, bar: 16 / 7, verse: 32 },
};
export const scoreOf = (level: LevelDef): Score => SCORES[LEVELS.find((l) => l.def === level)?.id ?? ''] ?? STREET;

/** Loudness of each layer when it is fully in. */
const MIX: Record<Layer, number> = { calm: 0.34, tension: 0.36, fight: 0.44 };
const THEME_GAIN = 0.4;
/** Drums and guitars come in above `on` and leave below `off`, so they do not flicker. */
export const FIGHT = { on: 0.62, off: 0.4 };
/** Effects quieter than `from` leave the music alone, and at `full` it has lost `most` of its loudness. */
const DUCK = { from: 0.03, full: 0.16, most: 0.5 };
/** Seconds for the mood to follow a threat up, and back down. */
const RISE = 1.2, FALL = 6;

/** Bosses and the lion are not here: they have their own music. */
const WEIGHT: Partial<Record<ZombieId, number>> = { walker: 1, runner: 1.4, brute: 3, bloater: 2, matron: 3, dog: 1.6, gator: 2.5, deer: 2, crawler: 0.5, ghoul: 3, tarman: 3, cackler: 3, glutton: 2, rat: 1.2, roaches: 0.8, riot: 2, mascot: 2.5, jumper: 1, vendor: 2.5, courier: 1.6, strongman: 5, stilts: 5, clowncar: 3, clown: 0.7, knives: 2, balloons: 2, double: 3, folded: 1.5, hyena: 1, chimp: 1, rhino: 2.6, python: 1.4, vulture: 0.7, penguin: 0.35, fishmonger: 2.5, drowned: 1.3, diver: 3.5, crab: 0.4 };
/** Metres at which a zombie counts in full, and no longer at all. */
const CLOSE = 6, FAR = 22;

/** Seconds for the memory of a kill to fade, and the most kills it holds. */
const COOLS = 9, HOTTEST = 6;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** How much trouble the player is in, 0 to 1. Zombies that have not noticed do not count, and `heat` is as if that many more were close. */
export function threat({ zombies, player }: Pick<World, 'player' | 'zombies'>, heat = 0): number {
  let sum = heat;
  for (const z of zombies) {
    if (z.state !== 'idle') sum += (WEIGHT[z.kind] ?? 0) * clamp01((FAR - Math.hypot(z.x - player.x, z.z - player.z)) / (FAR - CLOSE));
  }
  return 1 - Math.exp(-sum / 3.5);
}

/** Remembers the last kills and wounds, so a good shot who lets nothing get near still gets a fight. */
export class Heat {
  value = 0;
  private kills = 0;
  private health = 0;

  step(dt: number, kills: number, health: number): number {
    this.value *= Math.exp(-dt / COOLS);
    // A new game starts the count again.
    this.value += Math.max(0, kills - this.kills) + Math.max(0, this.health - health) / 15;
    this.kills = kills; this.health = health;
    return (this.value = Math.min(HOTTEST, this.value));
  }
}

/** Turns the threat into how much of each layer should be heard. */
export class Tide {
  level = 0;
  fighting = false;

  step(dt: number, danger: number): Record<Layer, number> {
    this.level += (danger - this.level) * (1 - Math.exp(-dt / (danger > this.level ? RISE : FALL)));
    this.fighting = this.level > (this.fighting ? FIGHT.off : FIGHT.on);
    return { calm: 1 - 0.5 * this.level, tension: clamp01((this.level - 0.12) / 0.3), fight: this.fighting ? 0.7 + 0.3 * clamp01((this.level - FIGHT.off) / 0.45) : 0 };
  }
}

/** What the music needs to know of a boss. See `boss` in World. */
export interface BossCue { phase: 'enter' | 'fight' | 'dying' | 'dead'; heads: readonly { dead: boolean }[]; charging: boolean }
/** The same for the Long Hauler. `anger` goes from 0 to 2, `spasm` lasts until its limbs launch, and `time` is the seconds since its entrance began. */
export interface HaulerCue { phase: BossCue['phase']; anger: number; spasm: boolean; charging: boolean; time: number }
/** The same for the attendant on the roof. `time` is the seconds since the opening scene began, `airborne` a leap, and `swarm` lasts while those it called are about. */
export interface AttendantCue { phase: BossCue['phase']; time: number; anger: number; airborne: boolean; rolling: boolean; swarm: boolean }
/** The same for the one at the gas station. `warning` lasts while he spits small flames, `flaming` while the real one is out, and `winds` counts the seconds of his death from the first turn of the hose, below 0 before that. */
export interface PumperCue { phase: BossCue['phase']; time: number; anger: number; warning: boolean; flaming: boolean; winds: number }
/** The same for the Rat King. `anger` is 1 once it has split and 2 once it swims, `hidden` lasts while it is out of sight and about to strike, and `winds` counts the seconds of its death from the last scream, below 0 before that. */
export interface RatKingCue { phase: BossCue['phase']; time: number; anger: number; hidden: boolean; winds: number }
/** The same for the news anchor. `onAir` lasts while he stands in the spotlight, `commercial` counts the seconds of a break and `deadFor` those of his death, both below 0 before that. `perched` is while he hides on a light tower. */
export interface AnchorCue { phase: BossCue['phase']; time: number; anger: number; onAir: boolean; commercial: number; perched: boolean; deadFor: number }
/** The same for the Ringmaster. `anger` is his act: 1 the cannon, 2 the elephant, 3 alone once that is down. `tense` lasts while he sits in the cannon or in a box, and `deadFor` counts the seconds of his death. */
export interface RingmasterCue { phase: BossCue['phase']; time: number; anger: number; tense: boolean; deadFor: number }
/** What the music needs to know of the amusement park: the Ferris wheel, and which of the buildings the player is in. */
export interface FairCue { wheel?: { state: string } | null; inside?: string | null }
/** The same for the polar bear. `anger` is 1 while the train is on its way, 2 once the floor is broken and 3 in his rage, `tense` lasts while he glides under the ice, and `deadFor` counts the seconds of his death. */
export interface PolarCue { phase: BossCue['phase']; time: number; anger: number; tense: boolean; deadFor: number }
/** What the music needs to know of the zoo: what the lion is up to, and which of the houses the player is in. */
export interface ZooCue { lion?: { mood: string } | null; inside?: string | null }
/** The same for the Captain. `anger` is 1 while he drags the boat about and 2 under the pier, `broken` once that is in pieces, `tense` lasts while he is in the river, and `loose` once his nets are off. */
export interface CaptainCue { phase: BossCue['phase']; time: number; anger: number; broken: boolean; tense: boolean; loose: boolean; deadFor: number }
export type CaptainLayer = 'haul' | 'drag' | 'under' | 'deck' | 'fog' | 'loose';
export type PolarLayer = 'hunt' | 'under' | 'train' | 'broken' | 'rage' | 'heart';
export type RingmasterLayer = 'parade' | 'whip' | 'cannon' | 'elephant' | 'mad' | 'roll';
export type BossLayer = 'stalk' | 'hunt' | 'rage';
export type HaulerLayer = 'stomp' | 'grind' | 'frenzy' | 'spasm';
export type AttendantLayer = 'pound' | 'siege' | 'fury' | 'swarm' | 'air';
export type RatKingLayer = 'court' | 'flood' | 'canon' | 'deep' | 'pipes';
export type AnchorLayer = 'bulletin' | 'headlines' | 'weather' | 'static' | 'live' | 'advert' | 'perch';
export type PumperLayer = 'duel' | 'gallop' | 'inferno' | 'draw' | 'blaze';

/** The music of one boss: its files, how loud each is and how it is timed. */
interface Piece {
  files: string;
  /** Loudness of each layer when it is fully in, and how many seconds it loops after. The first one is there from the start. */
  layers: Record<string, { loud: number; loop: number; /** Heard from its beginning each time, instead of in step with the others. */ fresh?: boolean }>;
  /** Loudness of what plays once. */
  once: Record<string, number>;
  /** Seconds in a bar. */
  bar: number;
  /** What plays first, and for how many seconds the layers wait for it. */
  opens?: { with: string; lasts: number };
  /** What plays as `tense` goes out, or as `strikes` begins if the stage has that. */
  release?: string;
  /** Seconds from its end until the street's own music comes back. */
  after: number;
}
const COLOSSUS: Piece = {
  files: 'boss', bar: 1.875, after: 11,
  layers: { stalk: { loud: 0.4, loop: LOOP }, hunt: { loud: 0.44, loop: LOOP }, rage: { loud: 0.4, loop: LOOP } }, once: { head: 0.55, end: 0.6 },
};
const HAULER: Piece = {
  files: 'hauler', bar: 2, opens: { with: 'land', lasts: 1.9 }, release: 'launch', after: 13,
  layers: { stomp: { loud: 0.42, loop: 96 }, grind: { loud: 0.44, loop: 96 }, frenzy: { loud: 0.36, loop: 96 }, spasm: { loud: 0.5, loop: 16 } }, once: { land: 0.6, launch: 0.55, end: 0.6 },
};
const ATTENDANT: Piece = {
  files: 'attendant', bar: 240 / 140, opens: { with: 'scene', lasts: 10.3 }, release: 'slam', after: 14,
  layers: { pound: { loud: 0.46, loop: 96 }, siege: { loud: 0.42, loop: 96 }, fury: { loud: 0.34, loop: 96 }, swarm: { loud: 0.26, loop: 96 }, air: { loud: 0.4, loop: 8 * 240 / 140 } }, once: { scene: 0.48, slam: 0.6, end: 0.6 },
};
const PUMPER: Piece = {
  files: 'pumper', bar: 1.5, opens: { with: 'scene', lasts: 9 }, release: 'ignite', after: 15,
  layers: { duel: { loud: 0.42, loop: 96 }, gallop: { loud: 0.42, loop: 96 }, inferno: { loud: 0.32, loop: 96 }, draw: { loud: 0.4, loop: 12 }, blaze: { loud: 0.44, loop: 12 } }, once: { scene: 0.5, ignite: 0.5, end: 0.6 },
};
const RAT_KING: Piece = {
  files: 'ratking', bar: 0.8, opens: { with: 'scene', lasts: RAT_SCENE.ends }, release: 'burst', after: 18,
  layers: { court: { loud: 0.4, loop: 96 }, flood: { loud: 0.42, loop: 96 }, canon: { loud: 0.32, loop: 96 }, deep: { loud: 0.46, loop: 96 }, pipes: { loud: 0.42, loop: 12.8 } }, once: { scene: 0.38, burst: 0.5, head: 0.42, end: 0.42 },
};
const ANCHOR: Piece = {
  files: 'anchor', bar: 1.6, opens: { with: 'scene', lasts: ANCHOR_SCENE.ends }, release: 'back', after: 16,
  layers: { bulletin: { loud: 0.4, loop: 96 }, headlines: { loud: 0.42, loop: 96 }, weather: { loud: 0.44, loop: 96 }, static: { loud: 0.46, loop: 96 }, live: { loud: 0.24, loop: 25.6 }, advert: { loud: 0.36, loop: 25.6, fresh: true }, perch: { loud: 0.42, loop: 12.8 } }, once: { scene: 0.44, head: 0.46, back: 0.5, end: 0.46 },
};
const RINGMASTER: Piece = {
  files: 'ringmaster', bar: 4 / 3, opens: { with: 'scene', lasts: RING_SCENE.ends }, release: 'boom', after: 12,
  layers: { parade: { loud: 0.36, loop: 96 }, whip: { loud: 0.42, loop: 96 }, cannon: { loud: 0.42, loop: 96 }, elephant: { loud: 0.46, loop: 96 }, mad: { loud: 0.24, loop: 64 / 3 }, roll: { loud: 0.4, loop: 32 / 3 } }, once: { scene: 0.5, head: 0.48, boom: 0.5, end: 0.46 },
};
/** Not a boss, but it comes for the player like one. */
const WHEEL: Piece = {
  files: 'wheel', bar: 1.5, release: 'snaps', after: 7,
  layers: { bolts: { loud: 0.44, loop: 8 }, rolls: { loud: 0.48, loop: 24, fresh: true } }, once: { snaps: 0.5, end: 0.5 },
};
const POLAR: Piece = {
  files: 'polar', bar: 1.5, opens: { with: 'scene', lasts: BEAR_SCENE.ends }, release: 'burst', after: 16,
  layers: { hunt: { loud: 0.46, loop: 96 }, under: { loud: 0.44, loop: 12 }, train: { loud: 0.46, loop: 12, fresh: true }, broken: { loud: 0.44, loop: 96 }, rage: { loud: 0.46, loop: 96 }, heart: { loud: 0.4, loop: 96 } }, once: { scene: 0.5, burst: 0.5, head: 0.5, end: 0.5 },
};
const CAPTAIN: Piece = {
  files: 'captain', bar: 1.5, opens: { with: 'scene', lasts: CAPTAIN_SCENE.ends }, release: 'board', after: 17,
  layers: { haul: { loud: 0.46, loop: 96 }, drag: { loud: 0.46, loop: 96 }, under: { loud: 0.44, loop: 12 }, deck: { loud: 0.44, loop: 96 }, fog: { loud: 0.44, loop: 96 }, loose: { loud: 0.46, loop: 96 } }, once: { scene: 0.5, board: 0.5, head: 0.5, end: 0.5 },
};
/** The lion once he leaps. Before that he is only heard in the level's own music. */
const LION: Piece = {
  files: 'lion', bar: 2, release: 'leaps', after: 8,
  layers: { hunts: { loud: 0.48, loop: 32, fresh: true } }, once: { leaps: 0.5, end: 0.46 },
};
/** Seconds a piece holds its breath after a head is lost. */
const BREATH = 1.6;

/** What a piece should do now. More `lost` than before is a blow, and `tense` going out plays the `release`. */
interface Stage { over: boolean; layers: Record<string, number>; lost: number; tense: boolean; /** Plays the `release` as it begins, instead of `tense` doing that. */ strikes?: boolean; /** Seconds of the end by now, for an end that belongs to what is seen. */ ends?: number; /** It cannot wait for the next bar. */ urgent: boolean; /** Seconds since it came, for a piece that opens with something. */ time: number }

/** How much of each layer the boss gets. The choir and horns wait for the first head to go, or for a charge. */
export function bossLayers({ phase, heads, charging }: BossCue, playerDead = false): Record<BossLayer, number> {
  if (phase === 'dying' || phase === 'dead') return { stalk: 0, hunt: 0, rage: 0 };
  if (phase === 'enter' || playerDead) return { stalk: 1, hunt: 0, rage: 0 };
  const lost = heads.filter((h) => h.dead).length;
  return { stalk: 1, hunt: 1, rage: Math.min(1, [0, 0.7, 1][Math.min(2, lost)] + (charging ? 0.5 : 0)) };
}

/** The Long Hauler gets louder as it gets angrier. While limbs burst out of it the band is stuck and only the boots go on. */
export function haulerLayers({ phase, anger, spasm, charging }: HaulerCue, playerDead = false): Record<HaulerLayer, number> {
  if (phase === 'dying' || phase === 'dead') return { stomp: 0, grind: 0, frenzy: 0, spasm: 0 };
  if (phase === 'enter' || playerDead) return { stomp: 1, grind: 0, frenzy: 0, spasm: 0 };
  if (spasm) return { stomp: 0.4, grind: 0, frenzy: 0, spasm: 1 };
  return { stomp: 1, grind: 1, frenzy: Math.min(1, [0, 0.7, 1][Math.min(2, anger)] + (charging ? 0.5 : 0)), spasm: 0 };
}

/** The attendant's fists go on for as long as it stands. In the air there is only the wind, and those it calls bring their own. */
export function attendantLayers({ phase, anger, airborne, rolling, swarm }: AttendantCue, playerDead = false): Record<AttendantLayer, number> {
  if (phase === 'dying' || phase === 'dead') return { pound: 0, siege: 0, fury: 0, swarm: 0, air: 0 };
  if (phase === 'enter' || playerDead) return { pound: 1, siege: 0, fury: 0, swarm: 0, air: 0 };
  if (airborne) return { pound: 0, siege: 0, fury: 0, swarm: 0, air: 1 };
  return { pound: 1, siege: 1, fury: Math.min(1, [0, 0.7, 1][Math.min(2, anger)] + (rolling ? 0.5 : 0)), swarm: swarm ? 1 : 0, air: 0 };
}

/** The one at the pump: a showdown. The band stops while he spits his warnings, and as he stumbles to his end, and is all fire while the flame is out. */
export function pumperLayers({ phase, anger, warning, flaming, winds }: PumperCue, playerDead = false): Record<PumperLayer, number> {
  const none = { duel: 0, gallop: 0, inferno: 0, draw: 0, blaze: 0 };
  if (phase === 'dead' || (phase === 'dying' && winds >= 0)) return none;
  if (phase === 'enter' || playerDead) return { ...none, duel: 1 };
  if (phase === 'dying' || (warning && !flaming)) return { ...none, draw: 1 };
  if (flaming) return { ...none, duel: 0.5, gallop: 0.7, blaze: 1 };
  return { ...none, duel: 1, gallop: 1, inferno: [0, 0.7, 1][Math.min(2, anger)] };
}

/** The Rat King dances until it splits. Then three voices chase each other, and in deep water the dance sinks under a choir. Out of sight there is only its feet. */
export function ratKingLayers({ phase, anger, hidden, winds }: RatKingCue, playerDead = false): Record<RatKingLayer, number> {
  const none = { court: 0, flood: 0, canon: 0, deep: 0, pipes: 0 };
  if (phase === 'dead' || (phase === 'dying' && winds >= 0)) return none;
  if (phase === 'enter' || playerDead) return { ...none, court: 1 };
  if (phase === 'dying' || hidden) return { ...none, pipes: 1 };
  if (anger < 1) return { ...none, court: 1, flood: 1 };
  return anger < 2 ? { ...none, court: 0.5, flood: 1, canon: 1 } : { ...none, flood: 0.55, canon: 0.35, deep: 1 };
}

/** The news: Top Stories, then the weather, then a tape that is falling apart. In a commercial break there is only the commercial, and the audience joins in while he is on the air. */
export function anchorLayers({ phase, anger, onAir, commercial, perched }: AnchorCue, playerDead = false): Record<AnchorLayer, number> {
  const none = { bulletin: 0, headlines: 0, weather: 0, static: 0, live: 0, advert: 0, perch: 0 };
  if (phase === 'dying' || phase === 'dead') return none;
  if (phase === 'enter' || playerDead) return { ...none, bulletin: 1 };
  if (commercial >= 0) return { ...none, advert: 1 };
  if (perched) return { ...none, perch: 1 };
  const live = onAir ? 1 : 0;
  if (anger < 1) return { ...none, bulletin: 1, headlines: 1, live };
  return anger < 2 ? { ...none, bulletin: 0.4, headlines: 0.5, weather: 1, live } : { ...none, headlines: 0.4, static: 1, live };
}

/** The Ringmaster has a band for every act, and only a drum roll while nobody knows where he will come out. */
export function ringmasterLayers({ phase, anger, tense }: RingmasterCue, playerDead = false): Record<RingmasterLayer, number> {
  const none = { parade: 0, whip: 0, cannon: 0, elephant: 0, mad: 0, roll: 0 };
  if (phase === 'dying' || phase === 'dead') return none;
  if (phase === 'enter' || playerDead) return { ...none, parade: 1 };
  if (tense) return { ...none, roll: 1 };
  if (anger < 1) return { ...none, parade: 1, whip: 1 };
  if (anger < 2) return { ...none, parade: 0.6, cannon: 1 };
  return anger < 3 ? { ...none, parade: 0.3, elephant: 1 } : { ...none, parade: 0.5, whip: 1, mad: 1 };
}

/** The polar bear: solid ice, the train that nobody can stop, broken ice, and a rage in which his heart can be heard. Under the ice little is left of any of them. */
export function polarLayers({ phase, anger, tense }: PolarCue, playerDead = false): Record<PolarLayer, number> {
  const none = { hunt: 0, under: 0, train: 0, broken: 0, rage: 0, heart: 0 };
  if (phase === 'dying' || phase === 'dead') return none;
  if (playerDead) return { ...none, under: 1 };
  if (phase === 'enter') return { ...none, hunt: 1 };
  if (anger === 1) return { ...none, train: 1 };
  if (tense) return { ...none, under: 1, heart: anger < 3 ? 0 : 0.7 };
  if (anger < 1) return { ...none, hunt: 1 };
  return anger < 3 ? { ...none, hunt: 0.35, broken: 1 } : { ...none, rage: 1, heart: 0.5 };
}

/** The Captain: a shanty for his crane, a heavier one for the boat, steps along the river bed, a pier in pieces, a hum in the fog, and what is under the nets. */
export function captainLayers({ phase, anger, broken, loose }: CaptainCue, playerDead = false): Record<CaptainLayer, number> {
  const none = { haul: 0, drag: 0, under: 0, deck: 0, fog: 0, loose: 0 };
  if (phase === 'dying' || phase === 'dead') return none;
  if (playerDead) return { ...none, fog: 1 };
  if (phase === 'enter' || anger < 1) return { ...none, haul: 1 };
  if (anger < 2) return { ...none, drag: 1 };
  if (anger < 3) return broken ? { ...none, under: 0.6, deck: 1 } : { ...none, under: 1 };
  return loose ? { ...none, loose: 1 } : { ...none, fog: 1 };
}

const over = (phase: BossCue['phase']): boolean => phase === 'dying' || phase === 'dead';
const colossusStage = (cue: BossCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: bossLayers(cue, playerDead), lost: cue.heads.filter((h) => h.dead).length, tense: false, urgent: cue.charging, time: Infinity });
const haulerStage = (cue: HaulerCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: haulerLayers(cue, playerDead), lost: 0, tense: cue.spasm && !playerDead, urgent: cue.charging, time: cue.time });

const attendantStage = (cue: AttendantCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: attendantLayers(cue, playerDead), lost: 0, tense: cue.airborne && !playerDead, urgent: cue.rolling || cue.swarm, time: cue.time });

const pumperStage = (cue: PumperCue, playerDead: boolean): Stage => {
  const fights = cue.phase === 'fight' && !playerDead, dying = cue.phase === 'dying';
  return {
    over: cue.phase === 'dead' || (dying && cue.winds >= 0), layers: pumperLayers(cue, playerDead), lost: 0, time: cue.time, ends: dying && cue.winds >= 0 ? cue.winds : undefined,
    tense: (dying && cue.winds < 0) || (fights && cue.warning && !cue.flaming), strikes: fights && cue.flaming, urgent: fights && cue.flaming,
  };
};

const ratKingStage = (cue: RatKingCue, playerDead: boolean): Stage => {
  const winds = cue.phase === 'dying' && cue.winds >= 0;
  return {
    over: cue.phase === 'dead' || winds, layers: ratKingLayers(cue, playerDead), lost: cue.anger, time: cue.time, ends: winds ? cue.winds : undefined,
    tense: !playerDead && (cue.phase === 'dying' || (cue.phase === 'fight' && cue.hidden)), urgent: false,
  };
};

const anchorStage = (cue: AnchorCue, playerDead: boolean): Stage => {
  const fights = cue.phase === 'fight' && !playerDead;
  return {
    over: over(cue.phase), layers: anchorLayers(cue, playerDead), lost: cue.anger, time: cue.time, ends: cue.phase === 'dying' && cue.deadFor >= 0 ? cue.deadFor : undefined,
    tense: fights && (cue.commercial >= 0 || cue.perched), urgent: fights && cue.onAir,
  };
};

const ringmasterStage = (cue: RingmasterCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: ringmasterLayers(cue, playerDead), lost: cue.anger, time: cue.time, ends: cue.phase === 'dying' && cue.deadFor >= 0 ? cue.deadFor : undefined, tense: cue.phase === 'fight' && cue.tense && !playerDead, urgent: false });

/** The bolts, the chase and the fall of the wheel. Null while it stands. */
export const wheelStage = (state: string | undefined, playerDead: boolean): Stage | null => {
  if (state !== 'breaks' && state !== 'rolls' && state !== 'lies') return null;
  const rolls = state === 'rolls' && !playerDead;
  return { over: state === 'lies', layers: { bolts: rolls ? 0 : 1, rolls: rolls ? 1 : 0 }, lost: 0, tense: false, strikes: rolls, urgent: rolls, time: Infinity };
};

const polarStage = (cue: PolarCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: polarLayers(cue, playerDead), lost: Math.max(0, cue.anger - 1), time: cue.time, ends: cue.phase === 'dying' && cue.deadFor >= 0 ? cue.deadFor : undefined, tense: cue.phase === 'fight' && cue.tense && cue.anger !== 1 && !playerDead, urgent: cue.phase === 'fight' && cue.anger === 1 });

const captainStage = (cue: CaptainCue, playerDead: boolean): Stage =>
  ({ over: over(cue.phase), layers: captainLayers(cue, playerDead), lost: Number(cue.broken) + Number(cue.loose), time: cue.time, ends: cue.phase === 'dying' && cue.deadFor >= 0 ? cue.deadFor : undefined, tense: cue.phase === 'fight' && cue.tense && !playerDead, urgent: cue.phase === 'fight' && cue.broken && cue.anger < 3 });

/** The lion's attack, and its end. `fled` says that he was driven off last, so the end may ring out while he is away. */
export const lionStage = (mood: string | undefined, fled: boolean, playerDead: boolean): Stage | null => {
  if (mood === 'attacks') return { over: false, layers: { hunts: playerDead ? 0.3 : 1 }, lost: 0, tense: false, strikes: true, urgent: true, time: Infinity };
  return mood !== undefined && fled ? { over: true, layers: { hunts: 0 }, lost: 0, tense: false, urgent: false, time: Infinity } : null;
};

/** Seconds the opening may stray from what is seen before it is put right. */
const STRAYS = 0.15;

/** Plays the piece of a boss. Its layers start together when it appears and run until it dies. */
class BossScore {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly layers = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; want: number }>();
  private loading = false;
  private began = 0;
  private lost = 0;
  private tense = false;
  private struck = false;
  private cut = false;
  private time = 0;
  private lull!: GainNode;
  private once: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** When the piece ended, or null before that. */
  private ended: number | null = null;

  constructor(private readonly piece: Piece, private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly decode: (name: string) => Promise<AudioBuffer>) {}

  /** Only one level needs them, and they are large in memory, so they wait for it. */
  prepare(): void {
    if (this.loading) return;
    this.loading = true;
    void (async () => { for (const name of [...Object.keys(this.piece.layers), ...Object.keys(this.piece.once)]) this.buffers.set(name, await this.decode(`${this.piece.files}-${name}`)); })();
  }

  /** True while the street's own music should keep out of the way. */
  update(stage: Stage | null, held: boolean): boolean {
    const now = this.ctx.currentTime, { bar, after } = this.piece;
    if (!stage) { this.stop(0.4); this.ended = null; return false; }
    this.prepare();
    const { lost, tense } = stage;
    if (stage.over) {
      if (this.ended === null) {
        const heard = this.layers.size > 0;
        this.stop(0.05);
        this.ended = heard ? now : now - after;
        if (heard) this.play('end', stage.ends);
      } else if (stage.ends !== undefined && held && this.once) {
        this.stop(0.05);
        this.cut = true;
      } else if (this.cut && !held) {
        this.cut = false;
        this.ended = now - (stage.ends ?? after);
        if (stage.ends !== undefined) this.play('end', stage.ends);
      }
      return now - this.ended < after;
    }
    // Fewer lost than before, or less time gone, is another try at the fight.
    if (this.ended !== null || lost < this.lost || stage.time < this.time) { this.stop(0.2); this.ended = null; }
    this.time = stage.time;
    // An opening belongs to what is seen, so it stops with it and is found again from there. `began` is when it will be over.
    const { opens } = this.piece;
    if (opens && stage.time < opens.lasts) {
      if (held) { this.stop(0.05); return true; }
      if (this.layers.size && Math.abs(this.began - now - (opens.lasts - stage.time)) > STRAYS) this.stop(0.03);
    }
    if (!this.layers.size) {
      if (!Object.keys(this.piece.layers).every((name) => this.buffers.has(name))) return true;
      this.start(stage);
    }
    if (lost > this.lost) {
      this.lost = lost;
      this.play('head');
      this.lull.gain.cancelScheduledValues(now);
      this.lull.gain.setTargetAtTime(0.12, now, 0.03);
      this.lull.gain.setTargetAtTime(1, this.next(bar, BREATH), 0.01);
    }
    const strikes = stage.strikes ?? false, launched = stage.strikes === undefined ? this.tense && !tense : strikes && !this.struck;
    this.struck = strikes;
    if (launched && this.piece.release) this.play(this.piece.release);
    this.tense = tense;
    for (const [name, layer] of this.layers) {
      const to = stage.layers[name];
      if (to === layer.want) continue;
      // In on the beat, on the first of a bar unless a charge cannot wait for it. Out as an echo.
      const rises = to > layer.want, first = name === Object.keys(this.piece.layers)[0];
      layer.gain.gain.cancelScheduledValues(now);
      if (this.piece.layers[name].fresh && !layer.want) { layer.src.stop(); layer.src = this.loop(name, layer.gain, now); }
      layer.gain.gain.setTargetAtTime(to * this.piece.layers[name].loud, rises && !first && !tense && !strikes ? this.next(stage.urgent || launched ? bar / 4 : bar) : now, first ? 0.3 : rises ? 0.01 : tense || name === 'spasm' ? 0.05 : 0.7);
      layer.want = to;
    }
    return true;
  }

  /** When the next bar, or part of one, begins. */
  private next(length: number, wait = 0): number {
    return this.began + Math.ceil(Math.max(0, this.ctx.currentTime + wait - this.began) / length) * length;
  }

  private start({ lost, time }: Stage): void {
    const { opens } = this.piece, wait = opens ? Math.max(0, opens.lasts - time) : 0;
    this.began = this.ctx.currentTime + Math.max(0.05, wait);
    this.lost = lost;
    if (opens && wait) this.play(opens.with, time);
    this.lull = this.ctx.createGain();
    this.lull.connect(this.out);
    for (const name of Object.keys(this.piece.layers)) {
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.lull);
      this.layers.set(name, { src: this.loop(name, gain, this.began), gain, want: 0 });
    }
  }

  private loop(name: string, to: AudioNode, when: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers.get(name)!;
    src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + this.piece.layers[name].loop;
    src.connect(to);
    src.start(when, LEAD);
    return src;
  }

  private play(name: string, from = 0): void {
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; gain.gain.value = this.piece.once[name];
    src.connect(gain).connect(this.out);
    src.start(0, from);
    this.once = { src, gain };
  }

  private stop(fade: number): void {
    const now = this.ctx.currentTime, playing = [...this.layers.values(), ...(this.once ? [this.once] : [])];
    for (const { src, gain } of playing) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, fade);
      src.stop(now + fade * 8);
    }
    this.layers.clear(); this.once = null; this.lost = 0; this.tense = false; this.struck = false; this.cut = false; this.time = 0;
  }
}

/** The cheerful tune of the garage's loudspeakers: how loud it is, how long it loops, and what it leaves of the street's music. */
const TUNE = { loud: 0.3, loop: (32 * 60) / 126, bed: 0.25 };
/** Seconds of the opening scene and the speed of the tape by then. The bite is at 1.7, and at 8.3 he is fully grown. */
const TAPE: readonly (readonly [number, number])[] = [[1.7, 1], [2.1, 0.7], [3.1, 0.8], [3.7, 0.55], [4.8, 0.6], [5.4, 0.45], [6.1, 0.5], [7.5, 0.25], [8.3, 0]];

/** How fast the loudspeakers play `time` seconds into the scene. */
export function tapeSpeed(time: number): number {
  const i = TAPE.findIndex(([t]) => t > time);
  if (i < 0) return 0;
  if (i === 0) return 1;
  const [t0, v0] = TAPE[i - 1], [t1, v1] = TAPE[i], sway = 1 + 0.05 * Math.sin(time * 11);
  return (v0 + ((v1 - v0) * (time - t0)) / (t1 - t0)) * sway;
}

/** Heard on the roof before the fight, and dragged down by what happens there. */
class Loudspeakers {
  private buffer?: AudioBuffer;
  private loading = false;
  private tape: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly decode: (name: string) => Promise<AudioBuffer>) {}

  prepare(): void {
    if (this.loading) return;
    this.loading = true;
    void this.decode('attendant-tune').then((buffer) => { this.buffer = buffer; });
  }

  /** `speed` is 0 while the tape stands still, and null when it should not be heard at all. */
  update(speed: number | null): boolean {
    const now = this.ctx.currentTime;
    if (speed === null || !this.buffer) {
      if (this.tape) { this.tape.gain.gain.setTargetAtTime(0, now, 0.25); this.tape.src.stop(now + 2); this.tape = null; }
      return false;
    }
    if (!this.tape) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.buffer;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + TUNE.loop;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(TUNE.loud, now, 0.6);
      src.connect(gain).connect(this.out);
      src.start(now, LEAD);
      this.tape = { src, gain };
    }
    this.tape.src.playbackRate.setTargetAtTime(speed, now, 0.04);
    return true;
  }
}

/** What the big screen plays in the opening of the city, in seconds of `world.opening`, and what it leaves of the street's music until that is over. */
const NEWS: readonly { name: string; from: number; to: number; loud: number }[] = [{ name: 'anchor-sting', from: 4.2, to: 9.2, loud: 0.34 }, { name: 'anchor-card', from: 9.2, to: 10.4, loud: 0.1 }];
const NEWS_BED = 0.3;
export const newsAt = (opening: number): string | null => NEWS.find(({ from, to }) => opening >= from && opening < to)?.name ?? null;

/** The sound of the broadcast. It follows the picture, also when that is paused or skipped. */
class Broadcast {
  private readonly buffers = new Map<string, AudioBuffer>();
  private loading = false;
  private now: { name: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly decode: (name: string) => Promise<AudioBuffer>) {}

  prepare(): void {
    if (this.loading) return;
    this.loading = true;
    for (const { name } of NEWS) void this.decode(name).then((buffer) => this.buffers.set(name, buffer));
  }

  /** `opening` is null when there is none. */
  update(opening: number | null, held: boolean): void {
    const name = opening === null || held ? null : newsAt(opening);
    if (this.now && this.now.name !== name) {
      this.now.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
      this.now.src.stop(this.ctx.currentTime + 0.1);
      this.now = null;
    }
    const buffer = name && this.buffers.get(name), piece = NEWS.find((n) => n.name === name);
    if (this.now || !buffer || !piece || opening === null) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; gain.gain.value = piece.loud;
    src.connect(gain).connect(this.out);
    src.start(0, opening - piece.from);
    this.now = { name: piece.name, src, gain };
  }
}

/** A piece for some places only: how loud it is, how long it loops, and what it leaves of the level's calm. */
interface Place { file: string; loud: number; loop: number; calm: number; /** In step with the level instead of from its beginning. */ steps?: boolean }
/** The fun house and the dark ride. */
const INSIDE: Place = { file: 'park-inside', loud: 0.3, loop: 48, calm: 0.15 };

const REPTILES: Place = { file: 'zoo-reptiles', loud: 0.34, loop: 48, calm: 0.1 };
/** The lion in the grass. */
const STALKS: Place = { file: 'lion-stalks', loud: 0.3, loop: 8, calm: 0.5, steps: true };

/** A loop that is heard in some places only. */
class Aside {
  private buffer?: AudioBuffer;
  private loading = false;
  private now: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  constructor(private readonly place: Place, private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly decode: (name: string) => Promise<AudioBuffer>) {}

  prepare(): void {
    if (this.loading) return;
    this.loading = true;
    void this.decode(this.place.file).then((buffer) => { this.buffer = buffer; });
  }

  /** What it leaves of the level's calm. `began` is when the level's music did. */
  update(on: boolean, began: number): number {
    const at = this.ctx.currentTime, { loud, loop, calm, steps } = this.place;
    if (this.now && !on) {
      this.now.gain.gain.setTargetAtTime(0, at, 0.6);
      this.now.src.stop(at + 4);
      this.now = null;
    } else if (!this.now && on && this.buffer) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.buffer;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + loop;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(loud, at, 0.8);
      src.connect(gain).connect(this.out);
      src.start(at, LEAD + (steps ? Math.max(0, at - began) % loop : 0));
      this.now = { src, gain };
    }
    return this.now ? calm : 1;
  }
}

/** Every layer runs all the time and in step. Only their loudness changes. */
export class Music {
  private readonly buffers = new Map<Layer, AudioBuffer>();
  private readonly gains = new Map<Layer, { src: AudioBufferSourceNode; gain: GainNode }>();
  private readonly tide = new Tide();
  private readonly heat = new Heat();
  private ctx!: AudioContext;
  private duck!: GainNode;
  private hush!: GainNode;
  private muffle!: BiquadFilterNode;
  private ear!: AnalyserNode;
  private heard!: Float32Array<ArrayBuffer>;
  private began = 0;
  private drummed = false;
  private score: Score | null = null;
  private colossus!: BossScore;
  private hauler!: BossScore;
  private attendant!: BossScore;
  private pumper!: BossScore;
  private ratKing!: BossScore;
  private anchor!: BossScore;
  private broadcast!: Broadcast;
  private ringmaster!: BossScore;
  private wheel!: BossScore;
  private polar!: BossScore;
  private captain!: BossScore;
  private lion!: BossScore;
  private fled = false;
  private funhouse!: Aside;
  private reptiles!: Aside;
  private stalks!: Aside;
  private speakers!: Loudspeakers;

  private bed!: GainNode;
  private menu?: AudioBuffer;
  private theme: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  private async decode(name: string): Promise<AudioBuffer> {
    return new OfflineAudioContext(2, 1, RATE).decodeAudioData((await open(files[`../assets/sounds/music/${name}.ogg`])).buffer);
  }
  /** The menu comes first, so its music is loaded apart. */
  async loadMenu(): Promise<void> { this.menu = await this.decode('menu'); }
  /** Whoever starts at the beginning finds the first level's music ready. */
  async load(): Promise<void> { if (!this.score) await this.choose(STREET); }

  /** Only one level's music is kept, as it is large in memory. The next one is heard as soon as it is ready. */
  private async choose(score: Score): Promise<void> {
    this.score = score;
    this.buffers.clear();
    for (const { src, gain } of this.gains.values()) {
      gain.gain.cancelScheduledValues(this.ctx.currentTime);
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
      src.stop(this.ctx.currentTime + 2);
    }
    this.gains.clear();
    this.drummed = false;
    // The last level's fight stays there.
    this.tide.level = 0; this.tide.fighting = false; this.heat.value = 0;
    for (const name of LAYERS) {
      const buffer = await this.decode(score.files + name);
      if (this.score !== score) return;
      this.buffers.set(name, buffer);
    }
  }

  /** `effects` is listened to, so the music can step back for it. */
  connect(ctx: AudioContext, out: AudioNode, effects: AudioNode): void {
    this.ctx = ctx;
    this.duck = ctx.createGain(); this.hush = ctx.createGain(); this.muffle = ctx.createBiquadFilter(); this.ear = ctx.createAnalyser();
    this.muffle.type = 'lowpass'; this.muffle.frequency.value = 16000; this.muffle.Q.value = 0.5;
    this.hush.gain.value = 0;
    this.ear.fftSize = 2048;
    this.heard = new Float32Array(this.ear.fftSize);
    effects.connect(this.ear);
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(this.muffle).connect(this.duck).connect(this.hush).connect(out);
    this.colossus = new BossScore(COLOSSUS, ctx, this.muffle, (name) => this.decode(name));
    this.hauler = new BossScore(HAULER, ctx, this.muffle, (name) => this.decode(name));
    this.attendant = new BossScore(ATTENDANT, ctx, this.muffle, (name) => this.decode(name));
    this.pumper = new BossScore(PUMPER, ctx, this.muffle, (name) => this.decode(name));
    this.ratKing = new BossScore(RAT_KING, ctx, this.muffle, (name) => this.decode(name));
    this.anchor = new BossScore(ANCHOR, ctx, this.muffle, (name) => this.decode(name));
    this.broadcast = new Broadcast(ctx, this.muffle, (name) => this.decode(name));
    this.ringmaster = new BossScore(RINGMASTER, ctx, this.muffle, (name) => this.decode(name));
    this.wheel = new BossScore(WHEEL, ctx, this.muffle, (name) => this.decode(name));
    this.polar = new BossScore(POLAR, ctx, this.muffle, (name) => this.decode(name));
    this.captain = new BossScore(CAPTAIN, ctx, this.muffle, (name) => this.decode(name));
    this.lion = new BossScore(LION, ctx, this.muffle, (name) => this.decode(name));
    this.reptiles = new Aside(REPTILES, ctx, this.bed, (name) => this.decode(name));
    this.stalks = new Aside(STALKS, ctx, this.bed, (name) => this.decode(name));
    this.funhouse = new Aside(INSIDE, ctx, this.bed, (name) => this.decode(name));
    this.speakers = new Loudspeakers(ctx, this.muffle, (name) => this.decode(name));
    // The page is not drawn while it is hidden, so `update` cannot do this. It brings the music back.
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.hush.gain.setTargetAtTime(0, ctx.currentTime, 0.15); });
  }

  private start({ loop, verse: length }: Score): void {
    this.began = this.ctx.currentTime + 0.05;
    // Any of the verses, so two games in a row do not open alike.
    const verse = Math.floor(Math.random() * Math.round(loop / length)) * length;
    for (const name of LAYERS) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.buffers.get(name)!;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + loop;
      gain.gain.value = 0;
      src.connect(gain).connect(this.bed);
      src.start(this.began, LEAD + verse);
      this.gains.set(name, { src, gain });
    }
  }

  /** The menu's piece starts from its beginning each time, and rings out when the game begins. */
  private playTheme(on: boolean): void {
    const now = this.ctx.currentTime;
    if (on && !this.theme && this.menu) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = this.menu;
      src.loop = true; src.loopStart = LEAD; src.loopEnd = LEAD + LOOP;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(THEME_GAIN, now, 0.4);
      src.connect(gain).connect(this.hush);
      src.start(now, LEAD);
      this.theme = { src, gain };
    } else if (!on && this.theme) {
      this.theme.gain.gain.cancelScheduledValues(now);
      this.theme.gain.gain.setTargetAtTime(0, now, 0.6);
      this.theme.src.stop(now + 4);
      this.theme = null;
    }
  }

  update(world: World & { boss?: BossCue | null; hauler?: HaulerCue | null; attendant?: AttendantCue | null; pumper?: PumperCue | null; ratking?: RatKingCue | null; anchor?: AnchorCue | null; ringmaster?: RingmasterCue | null; fair?: FairCue | null; bear?: PolarCue | null; captain?: CaptainCue | null; zoo?: ZooCue | null; opening?: number | null }, mood: Mood, dt: number): void {
    const now = this.ctx.currentTime, own = mood !== 'menu' && mood !== 'off';
    this.playTheme(mood === 'menu');
    // One waits beyond the woods, one in the parking lot, one on the garage roof, one at the gas station, one in the sewers, one in his studio, one in the big top, one under the ice and one in the river.
    if (own && world.level.woods) this.colossus.prepare();
    if (own && 'lot' in world.level && world.level.lot) this.hauler.prepare();
    if (own && 'station' in world.level && world.level.station) this.pumper.prepare();
    if (own && 'den' in world.level && world.level.den) this.ratKing.prepare();
    if (own && 'plaza' in world.level && world.level.plaza) { this.anchor.prepare(); this.broadcast.prepare(); }
    if (own && 'ring' in world.level && world.level.ring) { this.ringmaster.prepare(); this.wheel.prepare(); this.funhouse.prepare(); }
    if (own && scoreOf(world.level) === SCORES.zoo) { this.lion.prepare(); this.reptiles.prepare(); this.stalks.prepare(); }
    if (own && 'rink' in world.level && world.level.rink) this.polar.prepare();
    if (own && 'pier' in world.level && world.level.pier) this.captain.prepare();
    const opening = own && !world.anchor ? (world.opening ?? null) : null;
    this.broadcast.update(opening, mood === 'held');
    const top = 'roof' in world.level && world.level.roof ? world.level.storeys?.decks.find((d) => d.open) : undefined;
    if (own && top) { this.attendant.prepare(); this.speakers.prepare(); }
    const dead = world.player.dead, held = mood === 'held', bridge = this.colossus.update(own && world.boss ? colossusStage(world.boss, dead) : null, held);
    const lot = this.hauler.update(own && world.hauler ? haulerStage(world.hauler, dead) : null, held);
    const roof = this.attendant.update(own && world.attendant ? attendantStage(world.attendant, dead) : null, held);
    const station = this.pumper.update(own && world.pumper ? pumperStage(world.pumper, dead) : null, held);
    const den = this.ratKing.update(own && world.ratking ? ratKingStage(world.ratking, dead) : null, held);
    const plaza = this.anchor.update(own && world.anchor ? anchorStage(world.anchor, dead) : null, held);
    const ring = this.ringmaster.update(own && world.ringmaster ? ringmasterStage(world.ringmaster, dead) : null, held);
    const chase = this.wheel.update(own && !world.ringmaster ? wheelStage(world.fair?.wheel?.state, dead) : null, held);
    const mane = own && !world.bear ? world.zoo?.lion?.mood : undefined;
    if (mane !== 'away') this.fled = mane === 'flees';
    const rink = this.polar.update(own && world.bear ? polarStage(world.bear, dead) : null, held);
    const dock = this.captain.update(own && world.captain ? captainStage(world.captain, dead) : null, held);
    const hunted = this.lion.update(lionStage(mane, this.fled, dead), held), street = own && !bridge && !lot && !roof && !station && !den && !plaza && !ring && !chase && !rink && !dock && !hunted;
    const calm = Math.min(this.funhouse.update(street && !!world.fair?.inside, this.began), this.reptiles.update(street && world.zoo?.inside === 'reptiles', this.began), this.stalks.update(street && mane === 'stalks', this.began));
    const tape = world.attendant ? (tapeSpeed(world.attendant.time) > 0 && world.attendant.phase === 'enter' ? (held ? 0 : tapeSpeed(world.attendant.time)) : null) : top && !dead && within(top, world.player.x, world.player.z) ? 1 : null;
    const tune = this.speakers.update(own ? tape : null);
    this.bed.gain.setTargetAtTime(street ? (tune ? TUNE.bed : opening !== null ? NEWS_BED : 1) : 0, now, street ? 0.8 : 0.3);
    this.hush.gain.setTargetAtTime(mood === 'held' ? 0.7 : mood === 'off' ? 0 : 1, now, 0.2);
    const score = scoreOf(world.level);
    if (own && score !== this.score) void this.choose(score);
    if (this.buffers.size < LAYERS.length || !this.score) return;
    if (!this.gains.size) this.start(this.score);
    // While the street is frozen, so is the music's idea of it.
    const passed = mood === 'held' ? 0 : dt, heat = this.heat.step(passed, world.kills, world.player.health);
    const want = this.tide.step(passed, mood === 'play' && !world.player.dead ? threat(world, heat) : 0);
    this.gains.get('calm')!.gain.gain.setTargetAtTime(want.calm * MIX.calm * calm, now, 0.5);
    this.gains.get('tension')!.gain.gain.setTargetAtTime(want.tension * MIX.tension, now, 0.5);
    const drums = this.gains.get('fight')!.gain.gain;
    if (this.tide.fighting !== this.drummed) {
      this.drummed = this.tide.fighting;
      // In on the first beat of a bar, out as an echo.
      const bar = this.began + Math.ceil(Math.max(0, now - this.began) / this.score.bar) * this.score.bar;
      drums.cancelScheduledValues(now);
      drums.setTargetAtTime(want.fight * MIX.fight, this.drummed ? bar : now, this.drummed ? 0.01 : 1.2);
    }

    this.ear.getFloatTimeDomainData(this.heard);
    let power = 0;
    for (const v of this.heard) power += v * v;
    const loud = Math.sqrt(power / this.heard.length);
    const ducked = 1 - DUCK.most * clamp01((loud - DUCK.from) / (DUCK.full - DUCK.from));
    this.duck.gain.setTargetAtTime(ducked, now, ducked < this.duck.gain.value ? 0.03 : 0.4);
    // As if heard through a wall.
    this.muffle.frequency.setTargetAtTime(mood === 'held' ? 420 : 16000, now, mood === 'held' ? 0.08 : 0.15);
  }
}

/** What the gallery's jukebox plays from. */
export const SHELF = { files, LEAD, RATE, LOOP, MIX, THEME_GAIN, TUNE, PLACES: { INSIDE, REPTILES, STALKS }, PIECES: { COLOSSUS, HAULER, ATTENDANT, PUMPER, RAT_KING, ANCHOR, RINGMASTER, WHEEL, POLAR, CAPTAIN, LION } };
