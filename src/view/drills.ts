import type { WeaponId } from '../data/weapons';
import { LongDrill } from './longgun';
import { type GunDrill, PistolDrill } from './pistol';
import { ShotgunDrill } from './shotgun';

/** The guns that are raised, fired and loaded in their own way. The others are always held the same. */
export const drillsOf = (): Partial<Record<WeaponId, GunDrill>> => ({ pistol: new PistolDrill(), shotgun: new ShotgunDrill(), smg: new LongDrill('smg'), rifle: new LongDrill('rifle') });
