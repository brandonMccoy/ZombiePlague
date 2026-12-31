import { describe, expect, it } from 'vitest';
import { hasBoss } from '../src/data/level';
import { LEVELS } from '../src/data/levels';
import { World } from '../src/sim/world';
import { fightThrough } from '../src/view/rehearsal';

/** What the graphics card was seen to halt at, by level. */
const LATE: Record<string, string[]> = {
  'way-out': ['haulerFell'], garage: ['attendantFell', 'attendantTears'], forest: ['headBurst', 'bossFell'], town: ['pumperBeat:pump'],
  sewer: ['ratTears', 'slabBreaks'], city: ['anchorScene:glass', 'anchorBeat:bursts'], zoo: ['bearScene:paw', 'crashBeat:breaks', 'bearBeat:bursts'], docks: ['captainBeat:takes'], park: ['ringDied'],
};

describe('the rehearsal of a boss', () => {
  for (const { id, def } of LEVELS.filter((l) => hasBoss(l.def))) it(`goes from the entrance to the end in ${id}`, () => {
    const w = new World(def, 1, null, true), phases = new Set<string>(), seen = new Set<string>();
    for (const dt of fightThrough(w)) {
      expect(dt).toBeLessThan(1);
      phases.add(w.foe!.phase);
      for (const e of w.drainEvents()) seen.add('beat' in e ? `${e.type}:${e.beat}` : e.type);
    }
    expect([...phases]).toEqual(expect.arrayContaining(['enter', 'fight', 'dying']));
    expect(w.foe!.deadFor).toBeGreaterThan(10);
    for (const late of LATE[id] ?? []) expect([...seen]).toContain(late);
    expect(w.player.dead).toBe(false);
  });
});
