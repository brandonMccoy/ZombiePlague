import { describe, expect, it } from 'vitest';
import { bossName, hasBoss } from '../src/data/level';
import { LEVELS } from '../src/data/levels';
import { NO_INPUT, World } from '../src/sim/world';
import { scoreOf } from '../src/view/hud';
import { wayOut } from '../src/view/map';

/** Walks into the arena at the end of a level and waits until its boss fights. */
function meet(w: World): void {
  for (let t = 0; t < 90 && w.foe?.phase !== 'fight'; t += 1 / 30) {
    const { goal } = w.level, { player: p, span } = w, r = 'reach' in goal ? goal.reach : null;
    p.health = 100; w.events.length = 0;
    if (span && !w.boss && p.x < span.x + 31) { p.x = span.x + 31; p.z = span.z; }
    w.step({ ...NO_INPUT, moveX: span ? Number(!w.boss || p.x - w.boss.x < 13) : r ? (r.x0 + r.x1) / 2 - p.x : 1, moveZ: r && !span ? (r.z0 + r.z1) / 2 - p.z : 0, dodge: !!w.foe }, 1 / 30);
  }
}

describe('what the screen says in the fight with a boss', () => {
  for (const { def } of LEVELS.filter((l) => hasBoss(l.def))) it(`names ${bossName(def)} and how much is left`, () => {
    const w = new World(def, 1, null, true);
    meet(w);
    expect(w.foe?.phase).toBe('fight');
    expect(scoreOf(w).main).toBe(bossName(def));
    expect(scoreOf(w).more).toMatch(/left$/);
  });
  for (const [name, of, one] of [['polar bear', 'zoo', 'bear'], ['Ringmaster', 'fair', 'ringmaster']] as const) it(`points nowhere with the ${name} and says nothing once he is dead, as the level ends by itself`, () => {
    const w = new World(LEVELS.find((l) => l.def[of])!.def, 1, null, true);
    meet(w);
    expect(wayOut(w)).toBeNull();
    w[one]!.fall(0);
    expect(w[one]!.alive).toBe(false);
    expect(wayOut(w)).toBeNull();
    expect(scoreOf(w)).toEqual({ main: '', more: '' });
  });
});
