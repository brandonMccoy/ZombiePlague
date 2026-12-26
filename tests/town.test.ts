// @ts-expect-error The game itself has no use for the types of Node.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROPS, type PropDef, type PropId } from '../src/data/props';
import { PAINTS, town, TOWN, type Facing, type TownId } from '../src/data/town';

const LOOKS = Object.keys(TOWN) as TownId[];
const ROADSIDE: PropId[] = ['pickup', 'blockcar', 'camper', 'utilitypole', 'mailbox', 'couch', 'whitegoods', 'lpgtank', 'icebox', 'swingset', 'guardrail', 'chainlink', 'picketfence', 'woodfence', 'shoppingcart', 'dish', 'yardjunk', 'roadsign', 'townsign', 'billboard',
  'polesignclub', 'polesignburgers', 'polesigngas', 'rails', 'crossbuck', 'hopper', 'semi', 'coaltruck', 'polesdown'];

/** Name and size of every model in a file: [across, up, deep]. */
function models(file: string): Map<string, [number, number, number]> {
  const data = readFileSync(file), long = data.readUInt32LE(12), gltf = JSON.parse(data.subarray(20, 20 + long).toString('utf8'));
  return new Map(gltf.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined).map((n: { name: string; mesh: number }) => {
    const { min, max } = gltf.accessors[gltf.meshes[n.mesh].primitives[0].attributes.POSITION];
    return [n.name, [0, 1, 2].map((i) => max[i] - min[i])];
  }));
}

describe('the poor town', () => {
  it('turns a building with its front', () => {
    for (const look of LOOKS) for (const facing of [0, 90, 180, -90] as Facing[]) {
      const b = town(look, 10, -20, facing, 5), [wide, deep] = TOWN[look].size, across = Math.abs(facing) === 90;
      expect(b.x1 - b.x0).toBeCloseTo(across ? deep : wide); expect(b.z1 - b.z0).toBeCloseTo(across ? wide : deep);
      expect((b.x0 + b.x1) / 2).toBeCloseTo(10); expect((b.z0 + b.z1) / 2).toBeCloseTo(-20);
      expect(b.paint).toBeLessThan(PAINTS);
    }
  });

  const file = 'src/assets/models/town.glb', cars = 'src/assets/models/towncars.glb';
  it.runIf(existsSync(file) && existsSync(cars))('has models that fill their footprints and no more', () => {
    const all = new Map([...models(file), ...models(cars), ...models('src/assets/models/forest.glb')]), of = (id: string) => [...all].filter(([name]) => name.replace(/(\.leaf)?$/, '').replace(/\d+$/, '') === id && !name.endsWith('.leaf'));
    for (const look of LOOKS) {
      const found = of(look), [wide, deep] = TOWN[look].size;
      expect(found.length, look).toBeGreaterThan(0);
      // Eaves, bags and steps may stick out a little.
      for (const [name, [w, , d]] of found) { expect(w, name).toBeLessThan(wide + 0.5); expect(w, name).toBeGreaterThan(wide - 1.2); expect(d, name).toBeLessThan(deep + 0.75); expect(d, name).toBeGreaterThan(deep - 0.8); }
    }
    for (const id of ROADSIDE) {
      const found = of(id), def: PropDef = PROPS[id], [w, d] = def.size;
      expect(found.length, id).toBeGreaterThan(0);
      if (!def.round && def.solid !== false && !['polesdown', 'coaltruck'].includes(id)) for (const [name, size] of found) { expect(size[0], name).toBeLessThan(w + 0.35); expect(size[2], name).toBeLessThan(d + 0.7); }
    }
  });
});
