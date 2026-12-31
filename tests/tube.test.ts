import { describe, expect, it } from 'vitest';
import { bend, quad, unbend } from '../src/view/tube';

const W = 1920, H = 1080;

describe('the curved glass', () => {
  it('shows every point of the picture where the mouse finds it again', () => {
    for (let x = -1; x <= 1; x += 0.25) for (let y = -1; y <= 1; y += 0.25) {
      const p = unbend({ x, y }, W, H), back = bend(p, W, H);
      expect(back.x).toBeCloseTo(x, 5); expect(back.y).toBeCloseTo(y, 5);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), 'inside the window').toBeLessThan(1);
    }
  });
  it('leaves the middle alone and pulls the corners in the most', () => {
    expect(bend({ x: 0, y: 0 }, W, H)).toEqual({ x: 0, y: 0 });
    expect(unbend({ x: 1, y: 1 }, W, H).x).toBeLessThan(unbend({ x: 1, y: 0 }, W, H).x - 0.02);
  });
  it('takes a box to four corners', () => {
    const to = [{ x: 3, y: 5 }, { x: 98, y: 2 }, { x: 95, y: 47 }, { x: 6, y: 44 }] as const, m = quad(100, 50, to).slice(9, -1).split(',').map(Number);
    [[0, 0], [100, 0], [100, 50], [0, 50]].forEach(([x, y], i) => {
      const w = m[3] * x + m[7] * y + m[15];
      expect((m[0] * x + m[4] * y + m[12]) / w).toBeCloseTo(to[i].x, 3);
      expect((m[1] * x + m[5] * y + m[13]) / w).toBeCloseTo(to[i].y, 3);
    });
  });
});
