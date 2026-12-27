import { describe, expect, it } from 'vitest';
import { LINES } from '../src/data/park';
import street from '../src/view/street.ts?raw';

const files = Object.keys(import.meta.glob('../src/assets/sounds/{park,rides,ringmaster}/*.ogg'));
const there = (folder: string) => new Set(files.filter((f) => f.includes(`/${folder}/`)).map((f) => f.split('/').pop()!.replace(/\d+\.ogg$/, '')));
const named = (kind: string) => new Set([...street.matchAll(new RegExp(`'(${kind}-[a-z-]+)'`, 'g'))].map((m) => m[1]!));

describe('the sounds of level 7', () => {
  it.each([['park', ['park']], ['rides', ['ride', 'voice']], ['ringmaster', ['ring', 'crowd']]])('has a recording for everything in %s, and plays them all', (folder, kinds) => {
    const names = new Set(kinds.flatMap((k) => [...named(k)])), found = there(folder);
    found.delete('carousel');
    expect(names.size).toBeGreaterThan(10);
    expect([...names].filter((n) => !found.has(n))).toEqual([]);
    expect([...found].filter((n) => !names.has(n))).toEqual([]);
  });

  it('has the carousel, and a voice for every line of the loudspeakers', () => {
    expect(there('rides').has('carousel')).toBe(true);
    for (const line of Object.keys(LINES)) expect(there('rides').has(`voice-${line}`), line).toBe(true);
  });
});
