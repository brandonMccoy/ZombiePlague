import type { LevelDef } from '../data/level';
import { LEVELS, WAVES_ENTRY, type LevelEntry } from '../data/levels';
import { EVERYWHERE, GUISES, guisesOf, isLocal, LOCALS, type Local } from '../data/locals';
import type { ZombieId } from '../data/zombies';
import { loadAds } from './ads';
import { loadAnchor } from './anchor';
import { loadAttendant } from './attendant';
import { loadBeast } from './beast';
import { loadBoss } from './boss';
import { loadNews } from './broadcast';
import { loadCanvas } from './canvas';
import { loadCrows } from './crows';
import { loadDog, loadPoliceDog } from './dog';
import { loadElephant } from './elephant';
import { loadGhoul } from './ghoul';
import { loadGlutton } from './glutton';
import { loadHauler } from './hauler';
import { loadHelicopter } from './helicopter';
import { loadCaptain } from './captain';
import { loadLion } from './lion';
import { loadModels, loadScenery } from './models';
import { once, putAway } from './packs';
import { loadFolk, putAwayFolk, type Folk } from './people';
import { loadPumper } from './pumper';
import { loadRatKing } from './ratking';
import { loadPolar } from './polar';
import { loadRingmaster } from './ringmaster';
import { loadCart, loadThings } from './things';
import { loadOrcas } from './orca';
import { loadZoo } from './zooanimals';

/**
 * Everything that only some levels need, and how each is read. A level brings in what it needs as it loads, see gather(). So the start of
 * the game and its memory do not grow with the number of levels.
 */
const SUPPLIES = {
  policedog: loadPoliceDog, gator: () => loadBeast('gator'), deer: () => loadBeast('deer'), rat: () => loadBeast('rat'), ghoul: loadGhoul, glutton: loadGlutton,
  boss: loadBoss, hauler: loadHauler, attendant: loadAttendant, pumper: loadPumper, ratking: loadRatKing, anchor: loadAnchor, ringmaster: loadRingmaster, polar: loadPolar, captain: loadCaptain, elephant: loadElephant,
  heli: loadHelicopter, crow: loadCrows, canvas: loadCanvas, lion: loadLion, hyena: () => loadZoo('hyena'), chimp: () => loadZoo('chimp'), rhino: () => loadZoo('rhino'), python: () => loadZoo('python'), vulture: () => loadZoo('vulture'), penguin: () => loadZoo('penguin'), ads: loadAds, news: loadNews, things: loadThings, cart: loadCart, orcas: loadOrcas,
} satisfies Record<string, () => Promise<unknown>>;
type Supply = keyof typeof SUPPLIES;
/** Names of the pictures that go with a supply, where they differ from it. */
const PICTURES: Partial<Record<Supply, string[]>> = { ratking: ['ratking', 'ratling'], glutton: ['glutton', 'tentacle'], deer: ['deer', 'deergreen'], hyena: ['hyena', 'hyenabones'], things: [], cart: [], orcas: ['orca', 'orca2'] };

interface Needs { supplies: Supply[]; folks: Folk[]; /** Folders of src/assets/sounds. */ sounds: string[] }

/** Worked out from the level, so a new one with a boss or an animal of an old one needs nothing listed. A new boss or creature is added here. */
export function needsOf(level: LevelDef): Needs {
  const supplies = new Set<Supply>(), folks = new Set<Folk>(), sounds = new Set<string>();
  const kinds = new Set<ZombieId>([...level.zombies.map((z) => z.zombie), ...Object.keys(level.sends ?? {}) as ZombieId[]]);
  for (const kind of ['gator', 'deer', 'rat', 'ghoul', 'glutton', 'hyena', 'chimp', 'rhino', 'python', 'vulture', 'penguin'] as const) if (kinds.has(kind)) supplies.add(kind);
  const bring = (here: unknown, things: Supply[], heard: string[] = [], who: Folk[] = []) => {
    if (!here) return;
    for (const s of things) supplies.add(s);
    for (const s of heard) sounds.add(s);
    for (const f of who) folks.add(f);
  };
  const locals: readonly Local[] = level.locals ?? (level.crew ? [] : EVERYWHERE);
  for (const kind of ['walker', 'runner', 'brute'] as const) bring(kinds.has(kind) || !level.without?.includes(kind), [], [], LOCALS[kind].filter((w) => locals.includes(w)));
  bring(kinds.has('bloater') || !level.without?.includes('bloater'), [], [], ['gasbag']);
  bring(kinds.has('matron') || !level.without?.includes('matron'), [], [], ['mother', 'baby']);
  bring(kinds.has('tarman'), [], [], ['tarman']);
  bring(kinds.has('cackler'), [], ['cackler'], [...GUISES.cackler]);
  bring(level.crew === 'sewer', [], ['sewerfolk'], [...GUISES.sewerman, ...GUISES.sewerhand]);
  bring(level.crew === 'city' && !level.without?.includes('dog'), ['policedog']);
  bring(level.crew === 'city', ['ads', 'news', 'cart'], ['city'], [...GUISES.citizen, ...GUISES.cityrunner, ...GUISES.citybrute, 'jumper', 'courier', 'riotcop', 'teddy', ...GUISES.vendor]);
  bring(level.crew === 'park', ['things'], ['park', 'rides'], ['park', ...(['clown', 'stilts', 'knives', 'strongman', 'folded', 'balloons'] as const).flatMap((k) => GUISES[k])]);
  bring(level.crew === 'zoo', ['lion', 'hyena', 'chimp', 'rhino', 'python', 'vulture', 'penguin'], ['zoo', 'zoopark', 'rides'], ['zoofolk']);
  bring(level.crew === 'docks', ['orcas'], ['docks'], ['dockfolk', ...GUISES.diver, ...GUISES.docker]);
  bring(level.boss, ['boss'], ['boss']);
  bring(level.lot, ['hauler'], ['hauler']);
  // The film with the helicopter starts on this roof.
  bring(level.roof, ['attendant', 'heli', 'crow'], ['attendant'], ['soldiers']);
  bring(level.props.some((p) => p.prop === 'heliwreck'), ['heli']);
  bring(level.station, ['pumper'], ['pumper']);
  bring(level.den, ['ratking', 'rat'], ['ratking']);
  bring(level.plaza, ['anchor', 'ads', 'news'], ['anchor']);
  bring(level.ring, ['ringmaster', 'elephant'], ['ringmaster']);
  bring(level.rink, ['polar', 'lion'], ['polar']);
  bring(level.pier, ['captain'], ['captain']);
  bring(level.finale === 'escape', ['ringmaster', 'canvas', 'lion']);
  return { supplies: [...supplies], folks: [...folks], sounds: [...sounds] };
}

/** What every level has. */
export const loadBasics = (): Promise<unknown> => Promise.all([loadModels(), loadFolk('people').then(() => loadFolk('hero')), loadDog()]);

let last: Needs = { supplies: [], folks: [], sounds: [] };
/**
 * Reads what a level needs. The answer puts it in place and what only the last level needed away, so call it right before the level is
 * built, with no picture drawn in between.
 */
export const gather = (level: LevelDef): Promise<() => void> => fetchNeeds(needsOf(level), [WAVES_ENTRY, ...LEVELS].find((l) => l.def === level)?.scenery ?? []);

const FOLK: Record<Exclude<NonNullable<LevelDef['crew']>, 'town'>, Folk> = { sewer: 'crew', city: 'citizens', park: 'park', zoo: 'zoofolk', docks: 'dockfolk' };
/** The same for a single character of the gallery, dressed for one kind of level. Bosses go by their own names here, except the first one there was. */
export function gatherFor(who: ZombieId | 'player', crew?: LevelDef['crew']): Promise<() => void> {
  const supply = who === 'colossus' ? 'boss' : who;
  return fetchNeeds({ supplies: who === 'dog' && crew === 'city' ? ['policedog'] : supply in SUPPLIES ? [supply as Supply] : ['clowncar', 'stilts', 'knives', 'strongman'].includes(who) ? ['things'] : who === 'vendor' ? ['cart'] : [], folks: guisesOf(who, crew).length ? [...guisesOf(who, crew)] : who === 'bloater' ? ['gasbag'] : who === 'matron' ? ['mother'] : who === 'crawler' ? ['baby'] : who === 'courier' ? ['courier'] : who === 'riot' ? ['riotcop'] : who === 'mascot' ? ['teddy'] : who === 'jumper' ? ['jumper'] : who === 'tarman' ? ['tarman'] : isLocal(who) && crew === 'town' ? [...LOCALS[who]] : who === 'runner' && !crew ? [...LOCALS.runner] : who === 'brute' && !crew ? LOCALS.brute.filter((w) => EVERYWHERE.includes(w)) : crew && crew !== 'town' ? [FOLK[crew]] : [], sounds: [] }, crew === 'city' ? ['citygear'] : crew === 'park' ? ['funfair'] : []);
}

async function fetchNeeds(needs: Needs, scenery: LevelEntry['scenery']): Promise<() => void> {
  const [settle] = await Promise.all([loadScenery(scenery), ...needs.supplies.map((s) => once(s, SUPPLIES[s])), ...needs.folks.map(loadFolk)]);
  return () => {
    settle();
    for (const s of last.supplies) if (!needs.supplies.includes(s)) for (const p of PICTURES[s] ?? [s]) putAway(p);
    for (const f of last.folks) if (!needs.folks.includes(f)) putAwayFolk(f);
    last = needs;
  };
}
