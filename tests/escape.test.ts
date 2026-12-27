import { describe, expect, it } from 'vitest';
import { ESCAPE_BEATS, ESCAPE_SHOTS, escapeShotAt } from '../src/data/escape';
import { PARK } from '../src/data/fairground';
import { BIGTOP } from '../src/data/ringmaster';

describe('the film after the Ringmaster', () => {
  it('cuts from shot to shot without a gap, and none is over before it can be read', () => {
    expect(ESCAPE_SHOTS[0].from).toBe(0);
    ESCAPE_SHOTS.forEach((s, i) => {
      const { id, from, to } = escapeShotAt(s.from + 0.01);
      expect([id, from]).toEqual([s.id, s.from]);
      expect(to - from, s.id).toBeGreaterThan(1.3);
      if (i) expect(escapeShotAt(s.from - 0.01).id).toBe(ESCAPE_SHOTS[i - 1].id);
    });
    expect(escapeShotAt(ESCAPE_BEATS.black + 5).id).toBe(ESCAPE_SHOTS.at(-1)!.id);
  });

  it('tells its story in order', () => {
    const { silence, crack, ropes, falls, shut, in: inside, lights, thanks, night, covers, gone, boom, through, real, down, over, branch, ledge, splash, bank, back, laughs, breath, stops, eyes, steps, roars, black } = ESCAPE_BEATS;
    const told = [silence, crack, ...ropes, ...falls, shut, inside, lights, thanks, night, covers, gone, boom, through, real, down, over, ...branch, ledge, splash, bank, back, laughs, breath[0], stops, breath[1], eyes, ...steps, roars, black];
    expect([...told].sort((a, b) => a - b)).toEqual(told);
  });

  it('shows each moment in the shot that is about it', () => {
    const seen = { crack: 'snap', shut: 'blocked', in: 'dive', lights: 'ember', thanks: 'goodnight', night: 'goodnight', covers: 'swallowed', gone: 'last', boom: 'shot', through: 'burst', down: 'collapse', over: 'fence', ledge: 'ledge', splash: 'pool', back: 'laugh', stops: 'breath', eyes: 'breath', roars: 'roar' } as const;
    for (const [beat, shot] of Object.entries(seen)) expect(escapeShotAt(ESCAPE_BEATS[beat as keyof typeof seen]).id, beat).toBe(shot);
    for (const at of ESCAPE_BEATS.falls) expect(escapeShotAt(at).id).toBe('flee');
    for (const at of ESCAPE_BEATS.steps) expect(escapeShotAt(at).id).toBe('lion');
  });

  it('ends the level of the big top, whose cannon stands in the ring', () => {
    expect(PARK.finale).toBe('escape');
    expect(Math.hypot(BIGTOP.cannon.x, BIGTOP.cannon.z)).toBeLessThan(BIGTOP.radius);
  });
});
