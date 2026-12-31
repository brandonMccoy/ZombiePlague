import { describe, expect, it } from 'vitest';
import { hasBoss } from '../src/data/level';
import { LEVELS } from '../src/data/levels';
import { looksUp } from '../src/data/midtown';
import { World } from '../src/sim/world';
import { arrive, castOf, fightThrough, parade } from '../src/view/rehearsal';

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

  for (const { id, def } of LEVELS.filter((l) => hasBoss(l.def))) it(`shows everyone who lives in ${id}`, () => {
    const w = new World(def, 1, null, false), cast = castOf(w), shown = new Set<string>(), thrown = new Set<string>();
    expect(cast.length).toBeGreaterThan(3);
    for (const dt of parade(w)) { expect(dt).toBeLessThan(1); for (const z of w.zombies) shown.add(z.kind); for (const e of w.drainEvents()) thrown.add(e.type); }
    for (const kind of cast) expect([...shown]).toContain(kind);
    expect([...thrown]).toEqual(expect.arrayContaining(['shot', 'zombieDied', 'blast']));
    expect(w.player.dead).toBe(false);
  });

  it('looks up at the news and back, and at the lights beyond the park', async () => {
    const { parkShare } = await import('../src/view/opening');
    const city = LEVELS.find((l) => l.id === 'city')!.def, start = new World(city, 1, null, false), up: number[] = [];
    for (const dt of arrive(start)) { expect(dt).toBeLessThan(1); up.push(looksUp(start.opening)); }
    expect(Math.max(...up)).toBe(1); expect(start.opening).toBeNull();
    const w = new World(city, 1, null, true); let park = 0;
    for (const _ of fightThrough(w)) park = Math.max(park, parkShare(w));
    expect(park).toBeGreaterThan(0.95);
  });

  it('has no way in to show where a level starts at once', () => { expect([...arrive(new World(LEVELS[0].def, 1, null, false))]).toEqual([]); });
});
