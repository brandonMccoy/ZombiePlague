// @ts-expect-error The game itself has no use for the types of Node.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasModels } from '../src/assets/models';
import { townProp } from '../src/assets/town';
import { COASTS } from '../src/data/coasts';
import { PROPS, type PropDef, type PropId } from '../src/data/props';
import { PLAZA } from '../src/data/anchor';

const ids = Object.keys(PROPS) as PropId[], added = ids.slice(ids.indexOf('openmanhole'), ids.indexOf('gamebooth')).filter((id) => id !== 'taxijam');
/** Names and sizes, x along the front and z up the depth, of every model in a file of Blender's. */
function sizes(name: string): Map<string, [number, number, number]> {
  const path = `src/assets/models/${name}.glb`, out = new Map<string, [number, number, number]>();
  if (!existsSync(path)) return out;
  const b = readFileSync(path), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  for (const n of j.nodes) {
    if (n.mesh === undefined) continue;
    const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION]; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a.min[i]); hi[i] = Math.max(hi[i], a.max[i]); } }
    out.set(n.name, [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]);
  }
  return out;
}

describe('the city center', () => {
  it.skipIf(hasModels)('has something to show for every new thing in the streets', () => {
    expect(added.length).toBeGreaterThan(20);
    for (const id of added) expect(townProp(id, () => 0.3), id).not.toBeNull();
  });
  it('knows the coasts of the world for the map in the news', () => {
    expect(Object.values(COASTS).length).toBeGreaterThan(20);
  });
  const models = new Map([...sizes('midtown'), ...sizes('cityvans')]);
  it.skipIf(!hasModels || !models.size)('has models that fit where bodies and bullets are stopped', () => {
    for (const id of added) {
      const size = models.get(`${id}1`), [w, d] = (PROPS[id] as PropDef).size; expect(size, id).toBeDefined();
      // Lamps, arms and awnings may stand out, but only over people's heads, so tall things get more room.
      const room = id.endsWith('fall') ? 2 : size![1] > 2.2 ? 1.2 : 0.75; if (id === 'trafficlight' || (PROPS[id] as PropDef).solid === false) continue;
      expect(size![0], `${id} is too wide`).toBeLessThan(w + room); expect(size![2], `${id} is too deep`).toBeLessThan(d + room);
    }
    const [long, , wide] = models.get('newsvan1')!; expect(long).toBeLessThan(PLAZA.van[0] + 0.4); expect(wide).toBeLessThan(PLAZA.van[2] + 0.5);
  });
});
