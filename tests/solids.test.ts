import { expect, it } from 'vitest';
import { LEVELS } from '../src/data/levels';
import { resolveCircle } from '../src/sim/collision';
import { World } from '../src/sim/world';

it('finds the same walls near the player as in the whole level', () => {
  let compared = 0;
  for (const { def } of LEVELS) {
    const w = new World(def, 5);
    const look = w as unknown as { solids(o: { x: number; z: number }): readonly never[] };
    for (let i = 0; i < 400; i++) {
      w.player.x = Math.sin(i) * 60; w.player.z = Math.cos(i * 1.7) * 60;
      const a = { x: w.player.x + Math.sin(i * 3) * 45, z: w.player.z + Math.cos(i * 5) * 45 }, b = { ...a }, from = { ...a };
      resolveCircle(w.colliders, a, 0.8); resolveCircle(look.solids(b), b, 0.8);
      // Nobody gets into the middle of a building, from where the way out can lead past the list.
      if (Math.hypot(a.x - from.x, a.z - from.z) < 4) { expect(b).toEqual(a); compared++; }
    }
  }
  expect(compared).toBeGreaterThan(1500);
});
