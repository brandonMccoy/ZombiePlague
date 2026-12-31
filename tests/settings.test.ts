import { describe, expect, it } from 'vitest';
import { DEFAULTS, level, loudness, parseSettings, STEP } from '../src/data/settings';
import { heardFrom } from '../src/view/spatial';

describe('saved settings', () => {
  it('come back as they were', () => {
    const chosen = { master: 0.5, sfx: 0, music: 0.25, output: 'headphones', display: 'fullscreen', bars: 'off', diagnostics: 'off', vhs: 'on', wear: 0.4, crt: 'on' } as const;
    expect(parseSettings(JSON.stringify(chosen))).toEqual(chosen);
  });
  it('fall back to the defaults when missing or broken', () => {
    for (const bad of [null, '', '{', 'null', '7', '{"master":"loud","output":"tin can","display":1}']) expect(parseSettings(bad), String(bad)).toEqual(DEFAULTS);
    expect(parseSettings('{"master":9,"sfx":-2}')).toMatchObject({ master: 1, sfx: 0 });
  });
});

describe('levels', () => {
  it('step all the way down to silence and back to full', () => {
    let v = 1;
    for (let i = 0; i < 20; i++) v = level(v - STEP);
    expect(loudness(v)).toBe(0);
    for (let i = 0; i < 20; i++) v = level(v + STEP);
    expect(loudness(v)).toBe(1);
  });
});

describe('where sounds come from', () => {
  it('fade with distance in every direction', () => {
    for (const output of ['speakers', 'headphones'] as const) for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = [2, 6, 12, 20].map((d) => heardFrom(x * d, z * d, output).gain);
      for (let i = 1; i < at.length; i++) expect(at[i]).toBeLessThan(at[i - 1] * 0.8);
    }
  });
  it('are duller behind than ahead, but only on headphones', () => {
    expect(heardFrom(0, 5, 'headphones').hz).toBeLessThan(heardFrom(0, -5, 'headphones').hz * 0.6);
    expect(heardFrom(0, 5)).toEqual(heardFrom(0, -5));
    expect([heardFrom(0, -5, 'headphones').ahead, heardFrom(0, 5, 'headphones').ahead, heardFrom(0, 5).ahead]).toEqual([1, -1, 0]);
  });
});
