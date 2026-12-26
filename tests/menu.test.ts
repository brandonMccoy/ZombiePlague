import { expect, test } from 'vitest';
import { menuDead, WAVES_ENTRY } from '../src/data/levels';
import { ZOMBIES } from '../src/data/zombies';
import { distanceTo } from '../src/sim/collision';
import { World } from '../src/sim/world';

test('the dead behind the main menu stand clear of cars, walls and each other', () => {
  const { colliders } = new World(WAVES_ENTRY.def, 1), dead = menuDead();
  for (const [i, o] of dead.entries()) {
    // Arms and bellies reach a little further than the rules say.
    const reach = ZOMBIES[o.kind].radius + 0.2, name = `${o.kind} ${i}`;
    expect(Math.min(...colliders.map((c) => distanceTo(c, o.x, o.z))), name).toBeGreaterThan(reach);
    for (const other of dead.slice(i + 1)) expect(Math.hypot(o.x - other.x, o.z - other.z), name).toBeGreaterThan(reach + ZOMBIES[other.kind].radius);
  }
});
