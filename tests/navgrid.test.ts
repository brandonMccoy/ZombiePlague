import { expect, it } from 'vitest';
import type { Collider } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';

const bounds = { x0: -20, z0: -10, x1: 20, z1: 10 };
const things: Collider[] = [
  { kind: 'circle', x: -19.6, z: -9.7, r: 0.6 }, { kind: 'circle', x: 3.2, z: 1.4, r: 1.1 }, { kind: 'box', x: 4.6, z: 2, hx: 2.2, hz: 0.9, cos: Math.cos(0.5), sin: Math.sin(0.5) }, { kind: 'box', x: 19, z: 9, hx: 2, hz: 1, cos: 1, sin: 0 },
] as unknown as Collider[];
const state = (g: NavGrid) => { const { blocked, links } = g as unknown as { blocked: Uint8Array; links: Uint8Array }; return [[...blocked], [...links]]; };

it('knows the same ways after something came or went as if it had been so from the start', () => {
  const grid = new NavGrid(bounds, []);
  things.forEach((c, i) => { grid.shut(c); expect(state(grid)).toEqual(state(new NavGrid(bounds, things.slice(0, i + 1)))); });
  things.forEach((c, i) => { const left = things.slice(i + 1); grid.open(c, left); expect(state(grid)).toEqual(state(new NavGrid(bounds, left))); });
});
