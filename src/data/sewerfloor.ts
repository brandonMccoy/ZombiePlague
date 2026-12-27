import { clamp } from '../sim/math';
import type { Rect, Sewer } from './level';

/** Metres: how deep a channel is, and how far its bank slopes. */
const DEEP = 0.14, BANK = 0.35;
/** Height of a sewer's floor: everybody wades through the channels. */
export function sewerHeight({ channels }: Sewer, x: number, z: number): number {
  const into = (r: Rect) => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
  let best = 0;
  for (const c of channels) best = Math.max(best, into(c));
  return -DEEP * clamp(best / BANK, 0, 1);
}
