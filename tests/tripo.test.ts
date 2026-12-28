import { describe, expect, it } from 'vitest';
import { needsOf } from '../src/assets/supplies';
import { cast } from '../src/data/gallery';
import { LEVELS, WAVES_ENTRY } from '../src/data/levels';

describe('the dead made by Brandon', () => {
  it('walk only the first two levels', () => {
    expect(LEVELS.map((l) => needsOf(l.def).folks.includes('townsman'))).toEqual(LEVELS.map((_, i) => i < 2));
  });
  it('bring the bloater wherever there may be one', () => {
    for (const { def } of [WAVES_ENTRY, ...LEVELS]) if (def.zombies.some((z) => z.zombie === 'bloater') || !def.without?.includes('bloater')) expect(needsOf(def).folks).toContain('gasbag');
  });
  it('bring the matron wherever there may be one', () => {
    const all = [WAVES_ENTRY, ...LEVELS].filter(({ def }) => def.zombies.some((z) => z.zombie === 'matron') || !def.without?.includes('matron'));
    expect(all.length).toBeGreaterThan(1);
    for (const { def } of all) expect(needsOf(def).folks).toContain('mother');
  });
  it('are one more look of the walker in the gallery, and of nobody else', () => {
    const looks = (id: string) => cast({ beaten: [], bosses: {} }, true).find((e) => e.id === id)!.crews.filter((c) => c.crew === 'town').length;
    expect([looks('walker'), looks('runner'), looks('brute')]).toEqual([1, 0, 0]);
  });
});
