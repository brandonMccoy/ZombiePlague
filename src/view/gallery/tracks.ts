import { bossName, type LevelDef } from '../../data/level';
import { BOSSES, metBoss, visited, type BossId } from '../../data/gallery';
import { LEVELS } from '../../data/levels';
import type { Save } from '../../data/save';
import { anchorLayers, attendantLayers, bossLayers, captainLayers, haulerLayers, LAYERS, polarLayers, pumperLayers, ratKingLayers, ringmasterLayers, SCORES, SHELF, STREET, type Layer, type Score } from '../music';

/** A layer of a piece, or a piece that plays once, by the name of its file. */
export interface Part { file: string; loud: number; /** Seconds it loops after. Without it, it plays once. */ loop?: number }
export interface Version { name: string; parts: Part[] }
export interface Track { id: string; name: string; about: string; group: 'menu' | 'level' | 'boss' | 'film'; open: boolean; versions: Version[] }

/** The splash film's music lies with its sounds. */
export const OPENING = 'splash/music';
const { LOOP, MIX, THEME_GAIN, PIECES, PLACES, TUNE } = SHELF;
type Piece = (typeof PIECES)[keyof typeof PIECES];

/** As the fight brings the layers in, see Tide in music.ts. */
const HEARD: Record<string, Record<Layer, number>> = { Calm: { calm: 1, tension: 0, fight: 0 }, Tension: { calm: 0.75, tension: 1, fight: 0 }, Fight: { calm: 0.5, tension: 1, fight: 1 } };
const levelVersions = ({ files, loop }: Score): Version[] => Object.entries(HEARD).map(([name, mix]) => ({ name, parts: LAYERS.filter((l) => mix[l]).map((l) => ({ file: files + l, loud: MIX[l] * mix[l], loop })) }));

const looped = ({ files, layers }: Piece, mix: Record<string, number>): Part[] => Object.entries(mix).filter(([, k]) => k > 0).map(([name, k]) => ({ file: `${files}-${name}`, loud: layers[name].loud * k, loop: layers[name].loop }));
/** The opening of a piece, its parts in the order they are heard, and its end. */
function pieceVersions(piece: Piece, parts: [string, Record<string, number>][]): Version[] {
  const { files, once, opens } = piece, alone = (name: string, of: string): Version => ({ name, parts: [{ file: `${files}-${of}`, loud: once[of] }] });
  return [...(opens ? [alone('Opening', opens.with)] : []), ...parts.map(([name, mix]) => ({ name, parts: looped(piece, mix) })), ...(once.end ? [alone('The end', 'end')] : [])];
}

const FIGHT = { phase: 'fight', time: 0, tense: false, deadFor: -1 } as const, heads = (lost: number) => [0, 1, 2].map((i) => ({ dead: i < lost }));
const HAND = { ...FIGHT, broken: false, loose: false };
/** The parts of each fight, mixed by the same rules as in the fight itself. */
const FIGHTS: Record<Exclude<BossId, 'elephant'>, [keyof typeof PIECES, [string, Record<string, number>][]]> = {
  colossus: ['COLOSSUS', [['Stalking', bossLayers({ phase: 'enter', heads: heads(0), charging: false })], ['Hunting', bossLayers({ phase: 'fight', heads: heads(0), charging: false })], ['Raging', bossLayers({ phase: 'fight', heads: heads(2), charging: false })]]],
  hauler: ['HAULER', [['Fight', haulerLayers({ ...FIGHT, anger: 0, spasm: false, charging: false })], ['Frenzy', haulerLayers({ ...FIGHT, anger: 2, spasm: false, charging: false })], ['Spasm', haulerLayers({ ...FIGHT, anger: 0, spasm: true, charging: false })]]],
  attendant: ['ATTENDANT', [['Fight', attendantLayers({ ...FIGHT, anger: 0, airborne: false, rolling: false, swarm: false })], ['Fury', attendantLayers({ ...FIGHT, anger: 2, airborne: false, rolling: false, swarm: false })], ['The swarm', attendantLayers({ ...FIGHT, anger: 2, airborne: false, rolling: false, swarm: true })], ['In the air', attendantLayers({ ...FIGHT, anger: 0, airborne: true, rolling: false, swarm: false })]]],
  pumper: ['PUMPER', [['Duel', pumperLayers({ ...FIGHT, anger: 0, warning: false, flaming: false, winds: -1 })], ['Inferno', pumperLayers({ ...FIGHT, anger: 2, warning: false, flaming: false, winds: -1 })], ['The draw', pumperLayers({ ...FIGHT, anger: 0, warning: true, flaming: false, winds: -1 })], ['Blaze', pumperLayers({ ...FIGHT, anger: 0, warning: true, flaming: true, winds: -1 })]]],
  ratking: ['RAT_KING', [['The court', ratKingLayers({ ...FIGHT, anger: 0, hidden: false, winds: -1 })], ['The flood', ratKingLayers({ ...FIGHT, anger: 1, hidden: false, winds: -1 })], ['Deep water', ratKingLayers({ ...FIGHT, anger: 2, hidden: false, winds: -1 })], ['In the pipes', ratKingLayers({ ...FIGHT, anger: 0, hidden: true, winds: -1 })]]],
  anchor: ['ANCHOR', [['Headlines', anchorLayers({ ...FIGHT, anger: 0, onAir: false, commercial: -1, perched: false })], ['On air', anchorLayers({ ...FIGHT, anger: 0, onAir: true, commercial: -1, perched: false })], ['The weather', anchorLayers({ ...FIGHT, anger: 1, onAir: false, commercial: -1, perched: false })], ['Static', anchorLayers({ ...FIGHT, anger: 2, onAir: false, commercial: -1, perched: false })], ['Commercial break', anchorLayers({ ...FIGHT, anger: 0, onAir: false, commercial: 0, perched: false })], ['On the lights', anchorLayers({ ...FIGHT, anger: 0, onAir: false, commercial: -1, perched: true })]]],
  ringmaster: ['RINGMASTER', [['The whip', ringmasterLayers({ ...FIGHT, anger: 0 })], ['The cannon', ringmasterLayers({ ...FIGHT, anger: 1 })], ['The elephant', ringmasterLayers({ ...FIGHT, anger: 2 })], ['Madness', ringmasterLayers({ ...FIGHT, anger: 3 })], ['Drum roll', ringmasterLayers({ ...FIGHT, anger: 0, tense: true })]]],
  polar: ['POLAR', [['The hunt', polarLayers({ ...FIGHT, anger: 0 })], ['Under the ice', polarLayers({ ...FIGHT, anger: 0, tense: true })], ['The train', polarLayers({ ...FIGHT, anger: 1 })], ['Broken ice', polarLayers({ ...FIGHT, anger: 2 })], ['Rage', polarLayers({ ...FIGHT, anger: 3 })]]],
  captain: ['CAPTAIN', [['The crane', captainLayers({ ...HAND, anger: 0 })], ['The boat', captainLayers({ ...HAND, anger: 1 })], ['Under the pier', captainLayers({ ...HAND, anger: 2 })], ['Broken planks', captainLayers({ ...HAND, anger: 2, broken: true })], ['In the fog', captainLayers({ ...HAND, anger: 3, broken: true })], ['Without the nets', captainLayers({ ...HAND, anger: 3, broken: true, loose: true })]]],
};

/** Everything there is to hear. The street's own music belongs to the first level and to the wave mode. */
export function tracks(save: Pick<Save, 'beaten' | 'bosses'>, all = false): Track[] {
  const seen = (id: string) => all || visited(save, id), beaten = (id: string) => all || save.beaten.includes(id), alone = (file: string, loud: number, name = 'Whole piece'): Version => ({ name, parts: [{ file, loud }] });
  const place = (id: string, name: string, level: string, versions: Version[]): Track => ({ id, name, group: 'level', open: seen(level), about: `Heard in ${LEVELS.find((l) => l.id === level)?.name}`, versions });
  const extras: Record<string, Track[]> = {
    garage: [place('loudspeakers', 'Garage loudspeakers', 'garage', [{ name: 'On repeat', parts: [{ file: 'attendant-tune', loud: TUNE.loud, loop: TUNE.loop }] }])],
    city: [place('jingle', 'News jingle', 'city', [alone('anchor-sting', 0.4)])],
    park: [place('funhouse', 'The funhouse', 'park', [{ name: 'On repeat', parts: [{ file: PLACES.INSIDE.file, loud: 0.4, loop: PLACES.INSIDE.loop }] }]), place('wheel', 'The runaway wheel', 'park', pieceVersions(PIECES.WHEEL, [['The bolts give way', { bolts: 1 }], ['It rolls', { rolls: 1 }]]))],
    zoo: [place('reptiles', 'The reptile house', 'zoo', [{ name: 'On repeat', parts: [{ file: PLACES.REPTILES.file, loud: 0.4, loop: PLACES.REPTILES.loop }] }]), place('lion', 'The lion', 'zoo', [{ name: 'It stalks you', parts: [{ file: PLACES.STALKS.file, loud: 0.4, loop: PLACES.STALKS.loop }] }, ...pieceVersions(PIECES.LION, [['It attacks', { hunts: 1 }]])])],
  };
  const film = (id: string, name: string, level: string, versions: Version[]): Track => ({ id, name, group: 'film', open: beaten(level), about: `The film after ${LEVELS.find((l) => l.id === level)?.name}`, versions });
  return [
    { id: 'menu', name: 'Main theme', group: 'menu', about: 'The main menu', open: true, versions: [{ name: 'On repeat', parts: [{ file: 'menu', loud: THEME_GAIN, loop: LOOP }] }] },
    ...LEVELS.flatMap((level, i): Track[] => [
      { id: level.id, name: level.name, group: 'level', about: i ? `Level ${i + 1}` : 'Level 1 and Zombie Waves', open: seen(level.id), versions: levelVersions(SCORES[level.id] ?? STREET) },
      ...(extras[level.id] ?? []),
      ...(Object.keys(FIGHTS) as (keyof typeof FIGHTS)[]).filter((boss) => level.def[BOSSES[boss] as keyof LevelDef]).map((boss): Track => ({
        id: boss, name: bossName(level.def) ?? '', group: 'boss', about: `The boss of ${level.name}`, open: all || metBoss(save, level.id), versions: pieceVersions(PIECES[FIGHTS[boss][0]], FIGHTS[boss][1]),
      })),
    ]),
    { id: 'opening', name: 'The opening', group: 'film', about: 'The film before the main menu', open: true, versions: [alone(OPENING, 0.8)] },
    film('rescue', 'The rescue', 'garage', [alone('rescue-score', 0.7), alone('rescue-wakes', 0.7, 'Waking up')]),
    film('escape', 'Out of the big top', 'park', [alone('tent-score', 0.7)]),
  ];
}
