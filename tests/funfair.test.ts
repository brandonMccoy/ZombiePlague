// @ts-expect-error The game itself has no use for the types of Node.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasModels } from '../src/assets/models';
import { townProp } from '../src/assets/town';
import { FAIR, type FairDef, type FairId } from '../src/data/funfair';
import { PARK } from '../src/data/fairground';
import { BUMPERS, CAROUSEL, WHEEL } from '../src/data/park';
import { PROPS, type PropDef, type PropId } from '../src/data/props';
import { BIGTOP, CANVAS } from '../src/data/ringmaster';

const ids = Object.keys(PROPS) as PropId[], added = ids.slice(ids.indexOf('gamebooth'), ids.indexOf('trailerjam') + 1);
/** Names and sizes, x along the front, height, and z up the depth, of every model of the park. */
const models = new Map<string, [number, number, number]>(), path = 'src/assets/models/funfair.glb';
if (existsSync(path)) {
  const b = readFileSync(path), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  for (const n of j.nodes) {
    if (n.mesh === undefined) continue;
    const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
    for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION]; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a.min[i]); hi[i] = Math.max(hi[i], a.max[i]); } }
    models.set(n.name, [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]);
  }
}

describe('the amusement park', () => {
  it.skipIf(hasModels)('has something to show for every new thing in the way', () => {
    expect(added.length).toBeGreaterThan(24);
    for (const id of added) expect(townProp(id, () => 0.3), id).not.toBeNull();
  });
  it('keeps what the camera looks over low', () => {
    for (const b of PARK.buildings) if (b.look && b.facing === 180) expect(b.h, b.look).toBeLessThanOrEqual(3.8);
  });
  const has = it.skipIf(!hasModels || !models.size);
  has('has models that fit where bodies and bullets are stopped', () => {
    for (const id of added) {
      const size = models.get(`${id}1`), [w, d] = (PROPS[id] as PropDef).size; expect(size, id).toBeDefined();
      if ((PROPS[id] as PropDef).solid === false) continue;
      const room = /fall|slide|jam/.test(id) ? 2 : size![1] > 2.2 ? 1.6 : 0.8;
      expect(size![0], `${id} is too wide`).toBeLessThan(w + room); expect(size![2], `${id} is too deep`).toBeLessThan(d + room);
    }
  });
  has('has every version of every building', () => {
    for (const [id, { size: [w, d], n }] of Object.entries(FAIR) as [FairId, FairDef][]) for (let i = 1; i <= n; i++) {
      const size = models.get(`${id}${i}`); expect(size, `${id}${i}`).toBeDefined();
      expect(size![0], `${id}${i} is too wide`).toBeLessThan(w + 1); expect(size![2], `${id}${i} is too deep`).toBeLessThan(d + 1.2);
    }
  });
  has('has rides as large as their rules say', () => {
    const near = (name: string, axis: 0 | 1 | 2, want: number, off: number) => expect(Math.abs((models.get(name)?.[axis] ?? 0) - want), `${name} ${axis}`).toBeLessThan(off);
    near('ferriswheel1', 0, WHEEL.radius * 2, 0.6); near('carouselfloor1', 0, CAROUSEL.radius * 2, 0.6); near('bumperfloor1', 0, BUMPERS.floor.x1 - BUMPERS.floor.x0, 1);
    near('fallencanvas1', 0, CANVAS.radius * 2, 1.6); near('hoop1', 0, 2.7, 0.3); near('magicbox1', 1, BIGTOP.box[1], 0.5); near('ringcurb1', 0, (BIGTOP.radius + BIGTOP.curb[1]) * 2, 0.4);
  });
  has('seats the dead in halves that belong together', () => {
    for (let i = 1; i <= 6; i++) for (const part of ['', 'arms']) expect(models.has(`spectator${i}${part}`), `${i}${part}`).toBe(true);
  });
});
