import { AILMENTS, AILMENT_TICK, BUILDUP, CHILL, ELEMENT_IDS, type Affinity, type ElementId, type Elemental } from '../data/elements';

/** One ailment at work: how many more times it hurts, seconds until the next time, and how much. */
export interface Ailment { ticks: number; next: number; damage: number }

/** Everything elemental that is happening to a zombie, the player or an object. */
export interface Ailing {
  /** How close each ailment is to setting in, 0 to 1. */
  buildup: Record<ElementId, number>;
  /** Seconds since each buildup last grew. */
  calm: Record<ElementId, number>;
  active: Partial<Record<ElementId, Ailment>>;
}

const none = (): Record<ElementId, number> => ({ fire: 0, ice: 0, acid: 0, electric: 0 });
export const healthy = (): Ailing => ({ buildup: none(), calm: none(), active: {} });

/** Starts an ailment, or starts its countdown over. The stronger of two wins. Returns whether it is new. */
export function inflict(t: Ailing, id: ElementId, perSecond: number, seconds: number): boolean {
  const ticks = Math.max(1, Math.round(seconds / AILMENT_TICK)), damage = perSecond * AILMENT_TICK, now = t.active[id];
  t.buildup[id] = 0;
  if (now) {
    now.ticks = Math.max(now.ticks, ticks);
    now.damage = Math.max(now.damage, damage);
    return false;
  }
  t.active[id] = { ticks, next: AILMENT_TICK, damage };
  return true;
}

/**
 * Adds elemental damage to the buildup. Weaknesses fill it faster, resistances slower, and `tolerance` is how much it takes to fill.
 * `power` scales the damage of an ailment that sets in, and `lasts` its seconds. Returns the ailments that are new.
 */
export function buildUp(t: Ailing, elemental: Elemental, affinity: Affinity = {}, tolerance: number, power = 1, lasts = 1): ElementId[] {
  return ELEMENT_IDS.filter((id) => {
    const amount = (elemental[id] ?? 0) * (affinity[id] ?? 1);
    // What holds a body still cannot build up again meanwhile, so it always lets go.
    if (amount <= 0 || ((id === 'ice' || id === 'electric') && t.active[id])) return false;
    t.calm[id] = 0;
    // The sliver makes up for rounding, so 5 hits of a fifth fill it.
    if ((t.buildup[id] += amount / tolerance) < 1 - 1e-9) return false;
    return inflict(t, id, AILMENTS[id].damage * power, AILMENTS[id].seconds * lasts);
  });
}

/** Runs the countdowns and lets buildup drain away. Returns the damage due now, before resistances. */
export function updateAilments(t: Ailing, dt: number): Elemental {
  const due: Elemental = {};
  for (const id of ELEMENT_IDS) {
    if ((t.calm[id] += dt) > BUILDUP.holds) t.buildup[id] = Math.max(0, t.buildup[id] - BUILDUP.drain * dt);
    const a = t.active[id];
    if (!a || (a.next -= dt) > 0) continue;
    due[id] = a.damage;
    a.next += AILMENT_TICK;
    if (--a.ticks <= 0) delete t.active[id];
  }
  return due;
}

/** Seconds until an ailment is over, 0 when there is none. */
export function secondsLeft(t: Ailing, id: ElementId): number {
  const a = t.active[id];
  return a ? (a.ticks - 1) * AILMENT_TICK + a.next : 0;
}

/** Share of its speed a target has left: less with every bit of ice buildup, and 0 once frozen or while current runs through it. */
export const pace = (t: Ailing): number => (t.active.ice || t.active.electric ? 0 : 1 - CHILL * t.buildup.ice);
