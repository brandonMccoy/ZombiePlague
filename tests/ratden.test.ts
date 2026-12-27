import { describe, expect, it } from 'vitest';
import { DEN, denHeight, SLAB } from '../src/data/ratden';

const none = DEN.slabs.map(() => false), all = DEN.slabs.map(() => true);

describe('the chamber of the Rat King', () => {
  it('has slabs that stand out of the deepest water, and rubble that does not', () => {
    for (const s of DEN.slabs) {
      expect(denHeight(s.x, s.z, none)).toBe(SLAB.top);
      expect(denHeight(s.x, s.z, all)).toBeCloseTo(SLAB.rubble);
    }
    expect(SLAB.top).toBeGreaterThan(DEN.water.waist);
    expect(SLAB.rubble).toBeLessThan(DEN.water.waist);
  });

  it('lets the player walk up: no step is higher than a third of a metre', () => {
    const s = DEN.slabs[0];
    for (let r = 0; r < 4; r += 0.05) expect(Math.abs(denHeight(s.x - r - 0.05, s.z, none) - denHeight(s.x - r, s.z, none))).toBeLessThan(0.3);
  });

  it('keeps the grate, the ladder, the pipes and the way in clear of the slabs', () => {
    expect(denHeight(DEN.ladder.x, DEN.ladder.z, none)).toBe(0);
    expect(denHeight(DEN.gate.x + 1, 0, none)).toBe(0);
    for (let a = 0; a < 6.28; a += 0.1) expect(denHeight(Math.cos(a) * DEN.grate.r, Math.sin(a) * DEN.grate.r, none)).toBe(0);
    // Those on the camera's side did not look good, and hid what went into them.
    for (const p of DEN.pipes) expect(p.z).toBeLessThan(0);
    for (const p of DEN.pipes) expect(denHeight(p.x * 0.9, p.z * 0.9, none)).toBe(0);
  });
});
