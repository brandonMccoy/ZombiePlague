import { describe, expect, it } from 'vitest';
import { FOREST, ROUTE } from '../src/data/forest';
import { CREEK, bedAt, creekAt, groundIn, insideWoods } from '../src/data/woods';

const woods = FOREST.woods!;

describe('the shape of the forest', () => {
  it('has the whole route inside the way', () => {
    for (const [x, z] of ROUTE) expect(insideWoods(woods, x, z), `${x}, ${z}`).toBeGreaterThanOrEqual(-0.01);
  });
  it('sinks into the creeks and no deeper than a bed', () => {
    const middle = woods.creeks[0].points[2];
    expect(creekAt(woods, middle.x, middle.z)).toBeGreaterThan(0);
    expect(bedAt(woods, middle.x, middle.z)).toBeCloseTo(-CREEK.bed, 1);
  });
  it('is level underfoot along the way, except in the water', () => {
    for (const [x, z] of ROUTE) if (creekAt(woods, x, z) < -1.5) expect(Math.abs(groundIn(woods, x, z)), `${x}, ${z}`).toBeLessThan(0.05);
  });
});
