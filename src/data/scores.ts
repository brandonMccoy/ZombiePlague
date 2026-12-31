import { shelf } from './shelf';

/** One player's best stand in Zombie Waves. */
export interface Score { name: string; wave: number; kills: number; seconds: number }

/** How many the list holds, and the longest name. */
export const TOP = 10, NAME_LENGTH = 10;
const KEY = shelf('waves');

/** Further is better, then more kills. Of two alike the older stays ahead. */
const better = (a: Score, b: Score) => b.wave - a.wave || b.kills - a.kills;

/** The place a score would take, from 0, or null when it does not make the list. A run that ended before the first wave never does. */
export function placeOf(scores: readonly Score[], score: Score): number | null {
  const place = scores.filter((s) => better(s, score) <= 0).length;
  return score.wave > 0 && place < TOP ? place : null;
}

export const withScore = (scores: readonly Score[], score: Score): Score[] => [...scores, score].sort(better).slice(0, TOP);

/** What a name may hold, which is what the letters on screen offer. */
export const cleanName = (name: string): string => name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, NAME_LENGTH);

/** `name` is the last one entered, to start from next time. */
export interface Scores { list: Score[]; name: string }

/** Reads what was saved. Anything broken is left out. */
export function parseScores(saved: string | null): Scores {
  try {
    const raw = JSON.parse(saved ?? '{}') as { list?: unknown; name?: unknown } | null, list = Array.isArray(raw?.list) ? raw.list : [];
    const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
    return {
      name: typeof raw?.name === 'string' ? cleanName(raw.name) : '',
      list: list.filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
        .map((s) => ({ name: cleanName(String(s.name ?? '')).trim() || 'NO NAME', wave: whole(s.wave), kills: whole(s.kills), seconds: whole(s.seconds) }))
        .filter((s) => s.wave > 0).sort(better).slice(0, TOP),
    };
  } catch { return { list: [], name: '' }; }
}

export function loadScores(): Scores {
  try { return parseScores(localStorage.getItem(KEY)); } catch { return { list: [], name: '' }; }
}
/** Returns false where the browser refuses to keep anything. The list then lasts until the page closes. */
export function storeScores(scores: Scores): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(scores)); return true; } catch { return false; }
}
