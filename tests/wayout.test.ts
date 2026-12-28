import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS } from '../src/data/props';
import { ROUTE, WAY_OUT } from '../src/data/wayout';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World } from '../src/sim/world';

const solid = buildColliders(WAY_OUT), start = WAY_OUT.start;
const EMPTY = { ...WAY_OUT, zombies: [], spawns: [] };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);

describe('the way out', () => {
  const w = new World(EMPTY);
  const walk = w.nav.distancesTo(start.x, start.z);

  it('keeps matrons and bloaters out, placed or sent', () => {
    expect(WAY_OUT.zombies.some((z) => z.zombie === 'matron' || z.zombie === 'bloater')).toBe(false);
    const v = new World({ ...WAY_OUT, zombies: [], headStart: 900 }), kinds = new Set<string>();
    for (let t = 0; t < 240; t += 1 / 20) { v.player.health = 100; v.step(NO_INPUT, 1 / 20); for (const z of v.zombies) kinds.add(z.kind); if (v.zombies.length > 12) v.zombies = []; }
    expect(kinds.size).toBeGreaterThan(3);
    expect(kinds).not.toContain('matron');
    expect(kinds).not.toContain('bloater');
    expect(kinds).not.toContain('crawler');
  }, 60_000);

  it('has one way through, with no shortcut past a corner', () => {
    expect(length).toBeGreaterThan(500);
    // Corners can be cut a little, never a street.
    expect(w.toGoal!).toBeGreaterThan(length * 0.7);
    expect(w.toGoal!).toBeLessThan(length);
    let last = -1;
    for (const [x, z] of ROUTE) {
      const at = [0, 1, -1, 2, -2].flatMap((dx) => [0, 1, -1, 2, -2].map((dz) => walk(x + dx, z + dz))).find((d) => d < Infinity)!;
      expect(at, `corner ${x}, ${z}`).toBeGreaterThan(last);
      last = at;
    }
  });

  it('cannot be passed without going through every street of the route', () => {
    ROUTE.slice(1).forEach(([x, z], i) => {
      const [px, pz] = ROUTE[i], t = i === 4 || i === 8 ? 0.27 : i === 12 ? 0.68 : 0.5, cx = px + (x - px) * t, cz = pz + (z - pz) * t, shut = z === pz; // Clear of the small parking lot beside the fifth street and the park beside the ninth.
      const wall = { kind: 'box' as const, x: cx, z: cz, hx: shut ? 1 : 9.6, hz: shut ? 9.6 : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      const to = new NavGrid(WAY_OUT.bounds, [...solid, wall]).distancesTo(27, -88);
      expect(to(start.x, start.z), `street ${i + 1}`).toBe(Infinity);
    });
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...WAY_OUT.weapons, ...WAY_OUT.throwables, ...WAY_OUT.items, ...WAY_OUT.zombies, ...WAY_OUT.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} near ${near.map((c) => `${c.x},${c.z}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('keeps barrels off the start, the pickups and the zombies', () => {
    const rest = buildColliders({ ...WAY_OUT, props: WAY_OUT.props.filter((o) => !explosive(o.prop)) }), bad: string[] = [];
    for (const o of WAY_OUT.props.filter((o) => explosive(o.prop))) {
      const r = PROPS[o.prop].size[0] / 2, near = (list: readonly { x: number; z: number }[], gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < r + gap);
      if (rest.some((c) => distanceTo(c, o.x, o.z) < r) || near([...WAY_OUT.items, ...WAY_OUT.weapons, ...WAY_OUT.throwables], PLAYER.radius + 0.3) || near(WAY_OUT.zombies, 0.6) || near([start], 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    }
    expect(bad).toEqual([]);
  });

  it('is not beaten by kills, or by setting foot in the parking lot', () => {
    const v = new World(EMPTY);
    v.kills = 10_000;
    v.player.x = 41; v.player.z = -88;
    for (let i = 0; i < 200; i++) v.step({ ...NO_INPUT, moveX: -1 }, 1 / 60);
    expect(v.player.x).toBeLessThan(33);
    expect(v.beaten).toBe(false); // Its boss comes first, see hauler.test.ts.
  });

  it('brings its zombies out as the player gets near, and puts back those left behind', () => {
    const v = new World({ ...WAY_OUT, spawns: [] }), wake = WAY_OUT.wake!;
    expect(v.zombies.length).toBeGreaterThan(3);
    expect(v.zombies.length).toBeLessThan(20);
    for (const z of v.zombies) expect(Math.hypot(z.x - start.x, z.z - start.z)).toBeLessThanOrEqual(wake);
    const first = v.zombies.length;
    v.zombies.forEach((z) => { z.state = 'idle'; });
    v.player.x = 138; v.player.z = -88; v.player.invulnerable = 1e9;
    v.step(NO_INPUT, 1 / 60);
    expect(v.zombies.every((z) => z.x > 90)).toBe(true);
    v.zombies = [];
    v.player.x = start.x; v.player.z = start.z;
    v.step(NO_INPUT, 1 / 60);
    expect(v.zombies.length).toBe(first);
  });

  it.each(['walker', 'runner', 'brute', 'matron', 'dog'] as const)('lets a %s walk from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: { x: number; z: number }) => { const d = v.nav.distanceAt(z.x, z.z); return d > 10 && d < 90; };
    for (const corner of ROUTE.slice(1, -1)) {
      const near = WAY_OUT.spawns.filter((s) => Math.hypot(s.x - corner[0], s.z - corner[1]) < 34);
      const v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 }, props: WAY_OUT.props });
      near.forEach((s) => v.addZombie(kind, s.x, s.z));
      v.step(NO_INPUT, 1 / 30);
      for (let t = 0; t < 70 && v.zombies.some((z) => far(v, z)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 60_000);
});
