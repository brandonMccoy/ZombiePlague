import type { WeaponId } from '../data/weapons';

/** Real guns being reloaded and pumped, cut to length by art/reloads.py. */
const files = import.meta.glob<string>('../assets/sounds/reload/*.wav', { query: '?url&pack', import: 'default', eager: true });

/** Name and WAV file of every clip, for open(). */
export const clips = (): [string, string][] =>
  Object.entries(files).map(([path, note]) => [path.slice(path.lastIndexOf('/') + 1, -4), note]);

/** What is heard during each reload, and how far through it, from 0 to 1. Faster reloads close the gaps. The shotgun runs through its list once per shell. */
export const RELOADS: Record<WeaponId, readonly (readonly [at: number, clip: string])[]> = {
  // The slide stands open and is only let go, so nobody pulls it. See RELOAD_AT in pistol.ts.
  pistol: [[0.12, 'pistol-out'], [0.5, 'pistol-in'], [0.76, 'pistol-slide']],
  // These follow the left hand, see LOAD_AT in longgun.ts.
  smg: [[0.35, 'smg-out'], [0.67, 'smg-in'], [0.79, 'smg-bolt']],
  shotgun: [[0.5, 'shotgun-shell']],
  rifle: [[0.35, 'rifle-out'], [0.67, 'rifle-in'], [0.79, 'rifle-bolt']],
  minigun: [[0.03, 'rifle-out'], [0.3, 'smg-out'], [0.62, 'rifle-in'], [0.87, 'smg-bolt']],
  // The cap comes off, gas runs in, and one pull at the cord.
  chainsaw: [[0.02, 'chainsaw-cap'], [0.12, 'chainsaw-pour'], [0.5, 'chainsaw-start']],
  flamethrower: [[0.04, 'smg-out'], [0.5, 'rifle-in'], [0.84, 'smg-bolt']],
};

/** Seconds from a shotgun blast to the pump, at the normal rate of fire. */
export const PUMP_AT = 0.2;

/** Clips that start as a reload moves from one point to another. A step backward means a new reload began, and 1 that it finished or was cut short. */
export function dueSounds(id: WeaponId, from: number, to: number): string[] {
  if (to >= 1) return [];
  const start = to < from ? 0 : from;
  return RELOADS[id].filter(([at]) => at > start && at <= to).map(([, clip]) => clip);
}
