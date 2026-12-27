import { describe, expect, it } from 'vitest';
import { sewerWalls } from '../src/assets/sewer';
import { PROPS } from '../src/data/props';
import { sewerHeight } from '../src/data/sewerfloor';
import { UNDERCITY } from '../src/data/undercity';

const sewer = UNDERCITY.sewer!;
const inside = (x: number, z: number) => sewer.tunnels.some((t) => x > t.x0 && x < t.x1 && z > t.z0 && z < t.z1);

describe('the sewer', () => {
  it('has a wall wherever a tunnel ends, and none across one', () => {
    const walls = sewerWalls(sewer);
    expect(walls.length).toBeGreaterThan(100);
    for (const w of walls) {
      const a = (w.turn * Math.PI) / 180, nx = Math.sin(a), nz = Math.cos(a);
      expect(inside(w.x + nx * 0.5, w.z + nz * 0.5)).not.toBe(inside(w.x - nx * 0.5, w.z - nz * 0.5));
    }
  });

  it('has shallow water: nobody sinks deeper than the ankles', () => {
    for (const c of sewer.channels) {
      const h = sewerHeight(sewer, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2);
      expect(h).toBeLessThan(-0.1); expect(h).toBeGreaterThan(-0.2);
    }
    expect(sewerHeight(sewer, 0, 5)).toBe(-0);
  });

  it('only uses props that exist', () => { for (const p of UNDERCITY.props) expect(PROPS[p.prop]).toBeDefined(); });
});
