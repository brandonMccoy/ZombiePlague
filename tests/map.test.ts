import { describe, expect, it } from 'vitest';
import { GARAGE } from '../src/data/garage';
import { LEVEL } from '../src/data/level';
import { UNDERCITY } from '../src/data/undercity';
import { WAY_OUT } from '../src/data/wayout';
import { LEVELS } from '../src/data/levels';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { Outline, SMALL, strip, type Loop } from '../src/sim/outline';
import { Discovery, LIGHT } from '../src/sim/discovery';

describe('what the map has discovered', () => {
  it('starts with nothing', () => {
    const found = new Discovery(LEVEL);
    expect(found.spots).toHaveLength(0);
    expect(found.seen(LEVEL.start.x, LEVEL.start.z)).toBe(false);
  });
  it('is a circle round the player, which stays lit after they leave', () => {
    const found = new Discovery(LEVEL);
    found.light(0, 0);
    for (let a = 0; a < 360; a += 15) {
      const x = Math.cos(a * Math.PI / 180), z = Math.sin(a * Math.PI / 180);
      expect(found.seen(x * (LIGHT.open - 0.1), z * (LIGHT.open - 0.1))).toBe(true);
      expect(found.seen(x * (LIGHT.open + 0.1), z * (LIGHT.open + 0.1))).toBe(false);
    }
    found.light(50, 0);
    expect(found.seen(0, 0)).toBe(true);
    expect(found.seen(25, 0)).toBe(false);
  });
  it('covers a street from wall to wall, whichever side the player walks on', () => {
    // The first street of the first level is 19 m wide.
    for (const side of [-8.5, 0, 8.5]) {
      const found = new Discovery(WAY_OUT);
      for (let x = -30; x <= 30; x += 0.1) found.light(x, side);
      for (let x = -20; x <= 20; x += 2) for (const z of [-9.5, 0, 9.5]) expect(found.seen(x, z), `${side}: ${x}, ${z}`).toBe(true);
    }
  });
  it('covers a tunnel, but does not grow while the player stands still', () => {
    const found = new Discovery(UNDERCITY);
    for (let i = 0; i < 1000; i++) found.light(0, 5.5 + Math.sin(i) * 0.3);
    expect(found.seen(0, -6)).toBe(true);
    expect(found.spots.length).toBeLessThan(3);
  });
  it('stays on the floor the player is on', () => {
    const found = new Discovery(GARAGE), { pitch, decks } = GARAGE.storeys!, edge = GARAGE.bounds.x0 + pitch;
    found.light(edge - 1, 0);
    expect(found.seen(edge - 3, 0)).toBe(true);
    expect(found.seen(edge + 3, 0)).toBe(false);
    found.light(decks[1].x0 + 20, -20);
    expect(found.seen(decks[0].x0 + 20, -20)).toBe(false);
  });
});

describe('the outlines on the map', () => {
  const crossings = (loops: Loop[], x: number, z: number) => loops.reduce((n, { points }) => n + points.filter((a, i) => { const b = points[(i + 1) % points.length]; return (a.z > z) !== (b.z > z) && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x); }).length, 0);
  it('enclose the way from the start to the goal, and nothing the player cannot get to', () => {
    for (const { id, def } of LEVELS) {
      const colliders = buildColliders(def), out = new Outline(def, colliders), began = performance.now();
      out.update(def.start.x, def.start.z);
      const loops = out.loops(0), took = performance.now() - began, inside = (x: number, z: number) => crossings(loops, x, z) % 2 === 1;
      expect(inside(def.start.x, def.start.z), id).toBe(true);
      expect(took, id).toBeLessThan(3000);
      if (!def.storeys && 'reach' in def.goal) { const { x0, x1, z0, z1 } = def.goal.reach; let open = false; for (let x = x0; x <= x1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) open ||= inside(x, z); expect(open, id).toBe(true); }
      const { bounds: b } = def;
      for (let x = b.x0 + 3.3; x < Math.min(b.x1, strip(def, 0).x1); x += 5) for (let z = b.z0 + 3.3; z < b.z1; z += 5) {
        // The player cannot stand where a wall is, give or take the distance the line was simplified by.
        const room = Math.min(...colliders.filter((c) => !c.air && (c.kind === 'woods' || Math.max(c.kind === 'circle' ? c.r : c.hx, c.kind === 'circle' ? c.r : c.hz) >= SMALL)).map((c) => distanceTo(c, x, z)));
        if (inside(x, z)) expect(room, `${id} ${x}, ${z}`).toBeGreaterThan(0.1);
      }
    }
  });
  it('change when something that stood there is gone', () => {
    const colliders = buildColliders(LEVEL), out = new Outline(LEVEL, colliders), bus = colliders.find((c) => c.surface === 'car')!;
    out.update(LEVEL.start.x, LEVEL.start.z);
    const before = out.version;
    out.update(LEVEL.start.x, LEVEL.start.z);
    expect(out.version).toBe(before);
    colliders.splice(colliders.indexOf(bus), 1);
    out.update(LEVEL.start.x, LEVEL.start.z);
    expect(out.version).toBeGreaterThan(before);
    colliders.push(bus);
    out.update(LEVEL.start.x, LEVEL.start.z);
    expect(out.loose).toEqual([bus]);
  });
  it('are the same after things went one by one as if they had never stood there', () => {
    for (const { id, def } of LEVELS) {
      const colliders = buildColliders(def), out = new Outline(def, colliders), lines = (o: Outline) => { o.update(def.start.x, def.start.z); return o.loops(0); };
      lines(out);
      for (let i = 0; i < 6; i++) colliders.splice((i * 37) % colliders.length, 1), out.update(def.start.x, def.start.z);
      expect(lines(out), id).toEqual(lines(new Outline(def, colliders)));
    }
  });
});
