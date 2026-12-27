import { describe, expect, it } from 'vitest';
import street from '../src/view/street.ts?raw';

const files = Object.keys(import.meta.glob('../src/assets/sounds/{anchor,city}/*.ogg'));

describe('the sounds of level 6', () => {
  it.each(['anchor', 'city'])('has a recording for everything %s', (kind) => {
    const names = new Set([...street.matchAll(new RegExp(`'(${kind}-[a-z-]+)'`, 'g'))].map((m) => m[1]!));
    const there = new Set(files.filter((f) => f.includes(`/${kind}/`)).map((f) => f.split('/').pop()!.replace(/\d+\.ogg$/, '')));
    expect(names.size).toBeGreaterThan(10);
    expect([...names].filter((n) => !there.has(n))).toEqual([]);
    expect([...there].filter((n) => !names.has(n))).toEqual([]);
  });
});
