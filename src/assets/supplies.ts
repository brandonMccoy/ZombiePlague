import type { LevelDef } from '../data/level';
import { LEVELS, WAVES_ENTRY } from '../data/levels';
import type { ZombieId } from '../data/zombies';
import { loadAds } from './ads';
import { loadAnchor } from './anchor';
import { loadAttendant } from './attendant';
import { loadBeast } from './beast';
import { loadBoss } from './boss';
import { loadNews } from './broadcast';
import { loadCanvas } from './canvas';
import { loadCrows } from './crows';
import { loadDog } from './dog';
import { loadElephant } from './elephant';
import { loadGhoul } from './ghoul';
import { loadGlutton } from './glutton';
import { loadHauler } from './hauler';
import { loadHelicopter } from './helicopter';
import { loadLion } from './lion';
import { loadModels, loadScenery } from './models';
import { once, putAway } from './packs';
import { loadFolk, putAwayFolk, type Folk } from './people';
import { loadPumper } from './pumper';
import { loadRatKing } from './ratking';
import { loadRingmaster } from './ringmaster';

/**
 * Everything that only some levels need, and how each is read. A level brings in what it needs as it loads, see gather(). So the start of
 * the game and its memory do not grow with the number of levels.
 */
const SUPPLIES = {
  gator: () => loadBeast('gator'), deer: () => loadBeast('deer'), rat: () => loadBeast('rat'), ghoul: loadGhoul, glutton: loadGlutton,
  boss: loadBoss, hauler: loadHauler, attendant: loadAttendant, pumper: loadPumper, ratking: loadRatKing, anchor: loadAnchor, ringmaster: loadRingmaster, elephant: loadElephant,
  heli: loadHelicopter, crow: loadCrows, canvas: loadCanvas, lion: loadLion, ads: loadAds, news: loadNews,
} satisfies Record<string, () => Promise<unknown>>;
type Supply = keyof typeof SUPPLIES;
/** Names of the pictures that go with a supply, where they differ from it. */
const PICTURES: Partial<Record<Supply, string[]>> = { ratking: ['ratking', 'ratling'], glutton: ['glutton', 'tentacle'] };

interface Needs { supplies: Supply[]; folks: Folk[]; /** Folders of src/assets/sounds. */ sounds: string[] }

/** Worked out from the level, so a new one with a boss or an animal of an old one needs nothing listed. A new boss or creature is added here. */
export function needsOf(level: LevelDef): Needs {
  const supplies = new Set<Supply>(), folks = new Set<Folk>(), sounds = new Set<string>();
  const kinds = new Set<ZombieId>([...level.zombies.map((z) => z.zombie), ...Object.keys(level.sends ?? {}) as ZombieId[]]);
  for (const kind of ['gator', 'deer', 'rat', 'ghoul', 'glutton'] as const) if (kinds.has(kind)) supplies.add(kind);
  const bring = (here: unknown, things: Supply[], heard: string[] = [], who: Folk[] = []) => {
    if (!here) return;
    for (const s of things) supplies.add(s);
    for (const s of heard) sounds.add(s);
    for (const f of who) folks.add(f);
  };
  bring(level.crew === 'sewer', [], ['sewerfolk'], ['crew']);
  bring(level.crew === 'city', ['ads', 'news'], ['city'], ['citizens']);
  bring(level.crew === 'park', [], ['park', 'rides'], ['park']);
  bring(level.boss, ['boss'], ['boss']);
  bring(level.lot, ['hauler'], ['hauler']);
  // The film with the helicopter starts on this roof.
  bring(level.roof, ['attendant', 'heli', 'crow'], ['attendant'], ['soldiers']);
  bring(level.props.some((p) => p.prop === 'heliwreck'), ['heli']);
  bring(level.station, ['pumper'], ['pumper']);
  bring(level.den, ['ratking', 'rat'], ['ratking']);
  bring(level.plaza, ['anchor', 'ads', 'news'], ['anchor']);
  bring(level.ring, ['ringmaster', 'elephant'], ['ringmaster']);
  bring(level.finale === 'escape', ['ringmaster', 'canvas', 'lion']);
  return { supplies: [...supplies], folks: [...folks], sounds: [...sounds] };
}

/** What every level has. */
export const loadBasics = (): Promise<unknown> => Promise.all([loadModels(), loadFolk('people'), loadDog()]);

let last: Needs = { supplies: [], folks: [], sounds: [] };
/**
 * Reads what a level needs. The answer puts it in place and what only the last level needed away, so call it right before the level is
 * built, with no picture drawn in between.
 */
export async function gather(level: LevelDef): Promise<() => void> {
  const needs = needsOf(level), entry = [WAVES_ENTRY, ...LEVELS].find((l) => l.def === level);
  const [settle] = await Promise.all([loadScenery(entry?.scenery ?? []), ...needs.supplies.map((s) => once(s, SUPPLIES[s])), ...needs.folks.map(loadFolk)]);
  return () => {
    settle();
    for (const s of last.supplies) if (!needs.supplies.includes(s)) for (const p of PICTURES[s] ?? [s]) putAway(p);
    for (const f of last.folks) if (!needs.folks.includes(f)) putAwayFolk(f);
    last = needs;
  };
}
