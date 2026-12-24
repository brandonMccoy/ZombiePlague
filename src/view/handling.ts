import type { WeaponId } from '../data/weapons';
import { unpack } from './gunfire';

/** Real guns being reloaded and pumped, cut to length by art/reloads.py. */
const files = import.meta.glob<string>('../assets/sounds/reload/*.wav', { query: '?inline', import: 'default', eager: true });

/** Name and WAV file of every clip. */
export const clips = (): [string, Uint8Array<ArrayBuffer>][] =>
  Object.entries(files).map(([path, packed]) => [path.slice(path.lastIndexOf('/') + 1, -4), unpack(packed)]);

/** What is heard during each reload, and how far through it, from 0 to 1. Faster reloads close the gaps. The shotgun runs through its list once per shell. */
export const RELOADS: Record<WeaponId, readonly (readonly [at: number, clip: string])[]> = {
  pistol: [[0.02, 'pistol-out'], [0.4, 'pistol-in'], [0.68, 'pistol-rack'], [0.85, 'pistol-slide']],
  smg: [[0.03, 'smg-out'], [0.42, 'smg-in'], [0.65, 'smg-pull'], [0.83, 'smg-bolt']],
  shotgun: [[0.5, 'shotgun-shell']],
  rifle: [[0.03, 'rifle-out'], [0.48, 'rifle-in'], [0.82, 'rifle-bolt']],
  minigun: [[0.03, 'rifle-out'], [0.3, 'smg-out'], [0.62, 'rifle-in'], [0.87, 'smg-bolt']],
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
