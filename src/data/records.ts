import { shelf } from './shelf';

/** What one go at a level or at its boss came to. */
export interface Tally { seconds: number; kills: number }

/** The best ever done in one level. Null is not done yet. */
export interface LevelRecord { /** Fastest time through the whole level, its boss included. */ time: number | null; /** Most zombies killed in one go that beat the level. */ kills: number | null; /** Fastest time in which its boss died. */ boss: number | null }
/** By the id of the level. */
export type Records = Record<string, LevelRecord>;

const KEY = shelf('records');
export const NO_RECORD: Readonly<LevelRecord> = { time: null, kills: null, boss: null };

const faster = (old: number | null, now: number | undefined): number | null => (now === undefined ? old : old === null ? now : Math.min(old, now));

/** The records after a level is beaten. Without `run` the player only fought the boss, and without `boss` there was none. */
export function withResult(records: Records, id: string, run: Tally | null, boss?: number): Records {
  const old = records[id] ?? NO_RECORD;
  return { ...records, [id]: { time: faster(old.time, run?.seconds), kills: run ? Math.max(old.kills ?? 0, run.kills) : old.kills, boss: faster(old.boss, boss) } };
}

/** Reads what was saved. Anything broken is left out. */
export function parseRecords(saved: string | null): Records {
  try {
    const raw = JSON.parse(saved ?? '{}') as unknown, number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, r]) => r && typeof r === 'object')
      .map(([id, r]) => [id, { time: number(r.time), kills: number(r.kills), boss: number(r.boss) }]));
  } catch { return {}; }
}

export function loadRecords(): Records {
  try { return parseRecords(localStorage.getItem(KEY)); } catch { return {}; }
}
/** Returns false where the browser refuses to keep anything. The records then last until the page closes. */
export function storeRecords(records: Records): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(records)); return true; } catch { return false; }
}
