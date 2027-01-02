import { describe, expect, it } from 'vitest';
import { needsOf } from '../src/assets/supplies';
import { cast } from '../src/data/gallery';
import { LEVELS, WAVES_ENTRY } from '../src/data/levels';
import { EVERYWHERE, LOCALS } from '../src/data/locals';

describe('the dead made by Brandon', () => {
  it('take the place of the older brutes, and there are some of each kind in the first two levels', () => {
    for (const { def } of [WAVES_ENTRY, ...LEVELS]) if (!def.crew) for (const who of LOCALS.brute) expect(needsOf(def).folks.includes(who)).toBe(EVERYWHERE.includes(who));
    for (const { def } of LEVELS.slice(0, 2)) for (const kind of ['walker', 'runner', 'brute'] as const) expect(LOCALS[kind].filter((w) => needsOf(def).folks.includes(w)).length).toBeGreaterThan(1);
  });
  it('walk only the first two levels', () => {
    for (const who of ['townsman', 'townswoman', 'biker'] as const) expect(LEVELS.map((l) => needsOf(l.def).folks.includes(who))).toEqual(LEVELS.map((_, i) => i < 2));
  });
  it('bring the bloater wherever there may be one', () => {
    for (const { def } of [WAVES_ENTRY, ...LEVELS]) if (def.zombies.some((z) => z.zombie === 'bloater') || !def.without?.includes('bloater')) expect(needsOf(def).folks).toContain('gasbag');
  });
  it('bring the matron wherever there may be one', () => {
    const all = [WAVES_ENTRY, ...LEVELS].filter(({ def }) => def.zombies.some((z) => z.zombie === 'matron') || !def.without?.includes('matron'));
    expect(all.length).toBeGreaterThan(1);
    for (const { def } of all) expect(needsOf(def).folks).toContain('mother');
  });
  it('bring the crawling babies wherever there is a matron to burst', () => {
    for (const { def } of [WAVES_ENTRY, ...LEVELS]) expect(needsOf(def).folks.includes('baby')).toBe(needsOf(def).folks.includes('mother'));
  });
  it('send the jumper, the courier, the riot cop and the mascot into the city center only', () => {
    for (const who of ['jumper', 'courier', 'riotcop', 'teddy'] as const) expect(LEVELS.filter((l) => needsOf(l.def).folks.includes(who)).map((l) => l.def.crew)).toEqual(['city']);
  });
  it('run the marathon wherever runners have no trade', () => {
    expect([WAVES_ENTRY, ...LEVELS].filter((l) => needsOf(l.def).folks.includes('marathoner')).map((l) => l.def.crew)).toEqual([WAVES_ENTRY, ...LEVELS].filter((l) => !l.def.crew || l.def.crew === 'town').map((l) => l.def.crew));
  });
  it('send the police dog into the city center, and the other dog everywhere else', () => {
    const dogs = LEVELS.filter(({ def }) => !def.without?.includes('dog'));
    expect(LEVELS.filter((l) => needsOf(l.def).supplies.includes('policedog')).map((l) => l.id)).toEqual(['city']);
    expect(dogs.length).toBeGreaterThan(1);
    expect(cast({ beaten: [], bosses: {} }, true).find((e) => e.id === 'dog')!.crews.map((c) => c.crew)).toContain('city');
  });
  it('are one more look of the walker and the brute in the gallery, and not of the runner', () => {
    const looks = (id: string) => cast({ beaten: [], bosses: {} }, true).find((e) => e.id === id)!.crews.filter((c) => c.crew === 'town').length;
    expect([looks('walker'), looks('runner'), looks('brute')]).toEqual([1, 0, 1]);
  });
});
