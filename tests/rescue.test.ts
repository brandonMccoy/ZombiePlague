import { describe, expect, it } from 'vitest';
import { FOREST } from '../src/data/forest';
import { GARAGE } from '../src/data/garage';
import { BEATS, searedAt, SHOTS, shotAt, WAKES, WRECK } from '../src/data/rescue';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { World } from '../src/sim/world';

describe('the flight from the roof into the woods', () => {
  it('cuts from shot to shot without a gap, and none is over before it can be read', () => {
    expect(SHOTS[0].from).toBe(0);
    SHOTS.forEach((s, i) => {
      const { id, from, to } = shotAt(s.from + 0.01);
      expect([id, from]).toEqual([s.id, s.from]);
      expect(to - from, s.id).toBeGreaterThan(1.5);
      if (i) expect(shotAt(s.from - 0.01).id).toBe(SHOTS[i - 1].id);
    });
    expect(shotAt(BEATS.black + 5).id).toBe(SHOTS.at(-1)!.id);
  });

  it('tells its story in order', () => {
    const { slap, click, rounds, light, touchdown, grabbed, liftoff, dropped, perches, caw, fires, windshield, engine, tail, falls, ground, blast, black } = BEATS;
    const told = [slap, click, rounds, light, touchdown, grabbed, liftoff, dropped, perches, caw, fires, windshield, engine, tail, falls, ground, blast, black];
    expect([...told].sort((a, b) => a - b)).toEqual(told);
    expect(WAKES.opens < WAKES.stirs && WAKES.stirs < WAKES.stands && WAKES.stands < WAKES.ends).toBe(true);
  });

  it('leaves from the level before the woods', () => {
    expect(GARAGE.roof).toBeDefined();
    expect(FOREST.woods).toBeDefined();
  });

  it('leaves the wreck in the field, solid and away from where the player wakes up', () => {
    const w = new World({ ...FOREST, zombies: [], spawns: [] }), solid = buildColliders(FOREST), { start, woods } = FOREST, field = woods!.field;
    for (const o of [WRECK, WRECK.tail]) {
      expect(o.x > field.x0 && o.x < field.x1 && o.z > field.z0 && o.z < field.z1).toBe(true);
      expect(solid.some((c) => distanceTo(c, o.x, o.z) < 0)).toBe(true);
      expect(searedAt(o.x, o.z)).toBe(1);
    }
    expect(Math.hypot(start.x - WRECK.x, start.z - WRECK.z)).toBeGreaterThan(6);
    expect(searedAt(start.x, start.z)).toBe(0);
    expect(w.toGoal).toBeGreaterThan(100);
  });
});
