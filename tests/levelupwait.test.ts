import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../src/data/level';
import { FOREST } from '../src/data/forest';
import { GARAGE } from '../src/data/garage';
import { MERCY_GAP } from '../src/data/mercygap';
import { MIDTOWN } from '../src/data/midtown';
import { UNDERCITY } from '../src/data/undercity';
import { WAY_OUT } from '../src/data/wayout';
import { NO_INPUT, World } from '../src/sim/world';

const STEP = 1 / 60;
const foe = (w: World) => w.boss ?? w.hauler ?? w.attendant ?? w.pumper ?? w.ratking ?? w.anchor;
function until(w: World, done: () => boolean, most: number): void {
  for (let i = 0; i < most * 60 && !done(); i++) { w.player.health = 100; w.step({ ...NO_INPUT, moveX: w.span && !(w.boss && w.player.x - w.boss.x > 14) ? 1 : 0 }, STEP); w.drainEvents(); }
}

describe('a level up from the experience of a boss', () => {
  const levels: [string, LevelDef][] = [['The Long Hauler', WAY_OUT], ['The Attendant', GARAGE], ['The Colossus', FOREST], ['The Pump Jockey', MERCY_GAP], ['The Rat King', UNDERCITY], ['the news anchor', MIDTOWN]];
  it.each(levels)('waits until %s has finished dying', (_, level) => {
    const w = new World({ ...level, zombies: [], spawns: [] }, 5, null, true);
    until(w, () => foe(w)?.phase === 'fight', 60);
    until(w, () => !w.cardsWait, 5);
    expect(foe(w)!.phase).toBe('fight');
    expect(w.cardsWait).toBe(false);
    if (w.boss) for (const h of w.boss.heads) {
      h.zombie.under = false;
      w['damageZombie'](h.zombie, 1e6, 0, 0, null);
      // A head that comes off is an end of its own.
      expect(w.cardsWait).toBe(true);
      if (w.boss.phase === 'fight') { until(w, () => false, 1); expect(w.cardsWait).toBe(true); until(w, () => !w.cardsWait, 5); expect(w.cardsWait).toBe(false); }
    } else if (w.ratking) for (let i = 0; i < 3; i++) {
      // Its health stops where the next part of the fight begins.
      const { zombie } = w.ratking.main, { anger } = w.ratking;
      zombie.under = false; w['damageZombie'](zombie, 1e6, 0, 0, null);
      if (i < 2) until(w, () => w.ratking!.anger > anger && !w.ratking!.change, 25);
    } else if (w.anchor) for (let i = 0; i < 6 && w.anchor.alive; i++) {
      // The same for his, and he goes off for a commercial before each.
      const { zombie } = w.anchor;
      until(w, () => !zombie.under, 25);
      w['damageZombie'](zombie, 1e6, 0, 0, null);
      if (w.anchor.alive) until(w, () => false, 14);
    } else { const { zombie } = (w.hauler ?? w.attendant ?? w.pumper)!; zombie.under = false; w['damageZombie'](zombie, 1e6, 0, 0, null); }
    expect(foe(w)!.phase).toBe('dying');
    expect(w.progression.pendingChoices).toBeGreaterThan(0);
    until(w, () => { if (foe(w)!.phase === 'dying') expect(w.cardsWait).toBe(true); return foe(w)!.phase === 'dead'; }, 20);
    expect(foe(w)!.phase).toBe('dead');
    expect(w.cardsWait).toBe(true);
    until(w, () => !w.cardsWait, 1.5);
    expect(w.cardsWait).toBe(false);
  }, 30_000);
});
