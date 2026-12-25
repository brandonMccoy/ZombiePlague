import { describe, expect, it } from 'vitest';
import { PROPS, type PropDef, type PropId } from '../src/data/props';
import { propCollider, raycast } from '../src/sim/collision';

const BLOCKERS: PropId[] = ['trashfire', 'roadblock', 'pileup', 'buswreck', 'rubble', 'bodypile', 'wirewall', 'rubblesmall', 'barricade'];

describe('street blockers', () => {
  it.each(BLOCKERS)('%s stops bullets from end to end, either way round', (prop) => {
    const [long] = PROPS[prop].size;
    for (const rot of [0, 90]) {
      const wall = propCollider({ prop, x: 0, z: 0, rot });
      for (let u = -long / 2 + 0.1; u < long / 2; u += 0.5) {
        const hit = rot ? raycast([wall], -20, u, 1, 0, 40) : raycast([wall], u, -20, 0, 1, 40);
        expect(hit).toBeLessThan(20);
      }
    }
  });

  it('burns only inside its own outline', () => {
    for (const { fires = [], size } of Object.values(PROPS) as PropDef[]) for (const [x, , z] of fires) {
      expect(Math.abs(x)).toBeLessThan(size[0] / 2);
      expect(Math.abs(z)).toBeLessThan(size[1] / 2);
    }
  });
});
