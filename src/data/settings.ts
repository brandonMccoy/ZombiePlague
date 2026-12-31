import { shelf } from './shelf';

/** What the player chose in the settings menu. Kept by the browser between visits. */
export interface Settings {
  /** Loudness from 0 to 1, in steps of `STEP`. */
  master: number; sfx: number; music: number;
  output: 'speakers' | 'headphones';
  display: 'windowed' | 'fullscreen';
  /** Health and ailments above the enemies' heads. */
  bars: 'on' | 'off';
  /** Frame rate, resolution and graphics card, under the minimap. */
  diagnostics: 'on' | 'off';
  /** The game as a worn video tape would play it. */
  vhs: 'on' | 'off';
  /** How worn that tape is, from 0 to 1. */
  wear: number;
  /** The game as seen on the curved glass of an old television. */
  crt: 'on' | 'off';
}

export const DEFAULTS: Settings = { master: 1, sfx: 1, music: 1, output: 'speakers', display: 'windowed', bars: 'on', diagnostics: 'on', vhs: 'off', wear: 0.75, crt: 'off' };
/** How far one press moves a level. */
export const STEP = 0.05;
const KEY = shelf('settings');

/** Rounds to whole steps, so twenty presses down end at exactly nothing. */
export const level = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) / STEP) / Math.round(1 / STEP);

/** Ears hear loudness by ratio, so a level is squared to make its middle sound like half. */
export const loudness = (value: number): number => value * value;

/** Reads what was saved. Anything missing or broken falls back to the default. */
export function parseSettings(saved: string | null): Settings {
  let raw: Partial<Record<keyof Settings, unknown>> = {};
  try { raw = (JSON.parse(saved ?? '{}') ?? {}) as typeof raw; } catch { /* Defaults, then. */ }
  const volume = (key: 'master' | 'sfx' | 'music' | 'wear') => { const v = raw[key]; return typeof v === 'number' && Number.isFinite(v) ? level(v) : DEFAULTS[key]; };
  return {
    master: volume('master'), sfx: volume('sfx'), music: volume('music'),
    output: raw.output === 'headphones' ? 'headphones' : DEFAULTS.output,
    display: raw.display === 'fullscreen' ? 'fullscreen' : DEFAULTS.display,
    bars: raw.bars === 'off' ? 'off' : DEFAULTS.bars,
    diagnostics: raw.diagnostics === 'off' ? 'off' : DEFAULTS.diagnostics,
    vhs: raw.vhs === 'on' ? 'on' : DEFAULTS.vhs,
    wear: volume('wear'),
    crt: raw.crt === 'on' ? 'on' : DEFAULTS.crt,
  };
}

// Browsers can refuse storage, in private windows for one. The settings then last until the page closes.
export function loadSettings(): Settings {
  try { return parseSettings(localStorage.getItem(KEY)); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(settings: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* See above. */ }
}
