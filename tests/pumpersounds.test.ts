import { expect, test } from 'vitest';

const files = import.meta.glob('../src/assets/sounds/pumper/*.ogg'), [code] = Object.values(import.meta.glob<string>('../src/view/street.ts', { query: '?raw', import: 'default', eager: true }));

test('every sound of the gas station attendant is there, and none is left over', () => {
  const gains = code.slice(code.indexOf('const IMPACT_GAIN'));
  const named = new Set([...gains.slice(0, gains.indexOf('};')).matchAll(/'((?:pumper|sewer)-[a-z]+)'/g)].map((m) => m[1]));
  const there = new Set(Object.keys(files).map((f) => f.slice(f.lastIndexOf('/') + 1).replace(/\d+\.ogg$/, '')));
  expect([...named].sort()).toEqual([...there].sort());
  for (const beat of ['pull', 'snap', 'lit', 'pump', 'burns', 'falls', 'out']) expect(there).toContain(`pumper-${beat}`);
});
