import { THROWABLES, THROWABLE_ORDER, type ThrowableId } from './throwables';
import { UPGRADES } from './upgrades';
import { WEAPONS, WEAPON_ORDER, type WeaponDef, type WeaponId } from './weapons';
import { PLAYER } from './player';
import { LEVELS, WAVES_ENTRY, type LevelEntry } from './levels';
import type { Tally } from './records';
import { shelf } from './shelf';

/** What the player takes from one level into the next. Health starts full again. */
export interface Carried {
  weapons: { id: WeaponId; mag: number; reserve: number }[];
  /** The weapon in hand. */
  weapon: WeaponId;
  throwables: Record<ThrowableId, number>;
  throwable: ThrowableId;
  armor: number;
  level: number;
  xp: number;
  /** Level ups without a card chosen yet. */
  pending: number;
  /** How many of each upgrade, by its id. */
  upgrades: Record<string, number>;
}

/** Where a level's boss waits, kept from the moment the player gets there. */
export interface Checkpoint {
  carried: Carried;
  /** What the run had beaten by then. */
  beaten: string[];
  /** Whether a win from here leaves the saved run alone. */
  replay: boolean;
  /** What the way here came to, for the level's records. It is gone once that go has beaten the level. */
  sofar?: Tally;
}

/** Written when a level is beaten and when a boss is reached. */
export interface Save {
  /** Every level ever beaten, which is what can be replayed. */
  beaten: string[];
  /** The game that Continue goes on with. */
  run: { beaten: string[]; carried: Carried } | null;
  /** The last time each boss was reached, by the id of its level. */
  bosses: Record<string, Checkpoint>;
}

/** One go at a level. `carried` is what it starts with, and null is a new game. */
export interface Session { level: LevelEntry; carried: Carried | null; beaten: string[]; replay: boolean; /** Starts where the boss waits. */ atBoss?: boolean; /** Of a start at the boss: what the way there came to, if the whole level still counts for its records. */ sofar?: Tally }

export const EMPTY_SAVE: Readonly<Save> = { beaten: [], run: null, bosses: {} };
const KEY = shelf('save');

export const newGame = (): Session => ({ level: LEVELS[0], carried: null, beaten: [], replay: false });

/** The endless mode starts with a pistol each time, and never touches the save. */
export const waveGame = (): Session => ({ ...newGame(), level: WAVES_ENTRY });

/** The first level this run has not beaten, or null once it has beaten them all. */
export const levelAfter = (beaten: readonly string[], levels = LEVELS): LevelEntry | null => levels.find((l) => !beaten.includes(l.id)) ?? null;

/** Goes on with the saved run, from the boss if it got that far. When it has beaten everything there is, the last level comes again. */
export function continued(save: Save, levels = LEVELS): Session | null {
  const next = levelAfter(save.run?.beaten ?? [], levels), boss = next && save.bosses[next.id];
  if (next && boss && !boss.replay) return bossStart(save, next);
  if (!save.run) return null;
  return { level: levelAfter(save.run.beaten, levels) ?? levels[levels.length - 1], carried: save.run.carried, beaten: save.run.beaten, replay: false };
}

/** Plays a beaten level again with the saved gear. */
export const replayed = (save: Save, level: LevelEntry): Session => ({ level, carried: save.run?.carried ?? null, beaten: save.run?.beaten ?? [], replay: true });

/** Starts at a level's boss with what the player had on reaching it. Without a checkpoint, with the saved gear. */
export function bossStart(save: Save, level: LevelEntry): Session {
  const at = save.bosses[level.id];
  return at ? { level, carried: at.carried, beaten: at.beaten, replay: at.replay, atBoss: true, ...(at.sofar && { sofar: at.sofar }) } : { ...replayed(save, level), atBoss: true };
}

/** The whole level again, for a session that may have started at its boss. */
export const fromTheStart = (save: Save, session: Session): Session => (session.atBoss ? { level: session.level, carried: save.run?.carried ?? null, beaten: session.beaten, replay: session.replay } : session);

/** The save after the player gets to a level's boss. */
export const reached = (save: Save, { level, beaten, replay }: Session, carried: Carried, sofar?: Tally): Save => ({ ...save, bosses: { ...save.bosses, [level.id]: { carried, beaten: [...beaten], replay, ...(sofar && { sofar }) } } });

/** What a whole go at a level has come to, with what came before a start at its boss. Null if it only fights the boss. */
export function tally(session: Session, now: Tally): Tally | null {
  if (!session.atBoss) return now;
  return session.sofar ? { seconds: session.sofar.seconds + now.seconds, kills: session.sofar.kills + now.kills } : null;
}

/** The save after a fight with a boss is lost or left. Its time still counts for the level, or dying would be a way to a better one. Its kills do not. */
export function lost(save: Save, session: Session, now: Tally): Save {
  const at = save.bosses[session.level.id], all = tally(session, now);
  return at?.sofar && all ? { ...save, bosses: { ...save.bosses, [session.level.id]: { ...at, sofar: { ...at.sofar, seconds: all.seconds } } } } : save;
}

/** The save after a level is beaten. A replay changes nothing but what is unlocked. */
export function won(save: Save, { level, beaten, replay }: Session, carried: Carried): Save {
  const add = (list: readonly string[]) => [...new Set([...list, level.id])];
  // Once the run has moved on, its bosses are only there to be fought again.
  const bosses = Object.fromEntries(Object.entries(save.bosses).map(([id, { sofar, ...at }]) => [id, { ...at, replay: replay ? at.replay : true, ...(sofar && id !== level.id && { sofar }) }]));
  return { beaten: add(save.beaten), run: replay ? save.run : { beaten: add(beaten), carried }, bosses };
}

/**
 * What comes right after a level is beaten, for a save that `won` was already applied to. The saved game goes on. A replay goes on as a
 * replay with what the player carries, until it gets to the level that the saved game is at. Null after the last level.
 */
export function onward(save: Save, session: Session, carried: Carried, levels = LEVELS): Session | null {
  const at = levelAfter(save.run?.beaten ?? [], levels);
  if (!session.replay) return at && continued(save, levels);
  const next = levels[levels.findIndex((l) => l.id === session.level.id) + 1];
  if (!next) return null;
  return next === at ? fromTheStart(save, continued(save, levels)!) : { level: next, carried, beaten: session.beaten, replay: true };
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? value as Record<string, unknown> : {});
const count = (value: unknown, most = Infinity, least = 0): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(least, Math.floor(value))) : least);
const names = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

const parseTally = (value: unknown): Tally => { const o = record(value); return { seconds: typeof o.seconds === 'number' && o.seconds >= 0 ? o.seconds : 0, kills: count(o.kills) }; };

function parseCarried(value: unknown): Carried {
  const raw = record(value), throwables = record(raw.throwables), taken = record(raw.upgrades);
  const saved = (Array.isArray(raw.weapons) ? raw.weapons : []).map(record);
  const weapons = WEAPON_ORDER.flatMap((id) => {
    const w = saved.find((s) => s.id === id), def: WeaponDef = WEAPONS[id];
    if ((!w && id !== PLAYER.startingWeapon) || (def.discard && !count(w?.mag) && !count(w?.reserve))) return [];
    // JSON has no Infinity, so endless ammo is known by the weapon.
    return [{ id, mag: w ? count(w.mag, 9999) : def.magSize, reserve: def.maxReserve === Infinity ? Infinity : count(w?.reserve, def.maxReserve) }];
  });
  const upgrades = Object.fromEntries(UPGRADES.map((u) => [u.id, count(taken[u.id], u.maxStacks)] as const).filter(([, n]) => n > 0));
  const extra = UPGRADES.reduce((sum, u) => sum + (upgrades[u.id] ?? 0) * (u.modifiers?.find((m) => m.stat === 'extraThrowables')?.value ?? 0), 0);
  return {
    weapons,
    weapon: weapons.find((w) => w.id === raw.weapon)?.id ?? weapons[0].id,
    throwables: Object.fromEntries(THROWABLE_ORDER.map((id) => [id, count(throwables[id], THROWABLES[id].carry + extra)])) as Record<ThrowableId, number>,
    throwable: THROWABLE_ORDER.find((id) => id === raw.throwable) ?? THROWABLE_ORDER[0],
    armor: count(raw.armor), level: count(raw.level, 999, 1), xp: count(raw.xp), pending: count(raw.pending, 99),
    upgrades,
  };
}

/** Reads what was saved. Anything broken, or gone from the game since, is left out. */
export function parseSave(saved: string | null): Save {
  let raw: Record<string, unknown> = {};
  try { raw = record(JSON.parse(saved ?? '{}')); } catch { /* No save, then. */ }
  const bosses = Object.fromEntries(Object.entries(record(raw.bosses)).filter(([, at]) => at && typeof at === 'object')
    .map(([id, at]) => { const o = record(at); return [id, { carried: parseCarried(o.carried), beaten: names(o.beaten), replay: o.replay !== false, ...(o.sofar && typeof o.sofar === 'object' ? { sofar: parseTally(o.sofar) } : {}) }]; }));
  return { beaten: names(raw.beaten), run: raw.run ? { beaten: names(record(raw.run).beaten), carried: parseCarried(record(raw.run).carried) } : null, bosses };
}

export function loadSave(): Save {
  try { return parseSave(localStorage.getItem(KEY)); } catch { return { ...EMPTY_SAVE, bosses: {} }; }
}
/** Returns false where the browser refuses to keep anything. The save then lasts until the page closes. */
export function storeSave(save: Save): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(save)); return true; } catch { return false; }
}
