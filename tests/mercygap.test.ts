import { describe, expect, it } from 'vitest';
import { MERCY_GAP, ROUTE } from '../src/data/mercygap';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS } from '../src/data/props';
import { PUDDLE, ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo, propCollider } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World } from '../src/sim/world';

const solid = buildColliders(MERCY_GAP), start = MERCY_GAP.start;
const EMPTY = { ...MERCY_GAP, zombies: [], spawns: [] };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);
const inside = (o: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number, by = 0) => x > o.x0 + by && x < o.x1 - by && z > o.z0 + by && z < o.z1 - by;

describe('the poor town', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('has one way through, about as long as the first level, with no shortcut past a corner', () => {
    expect(length).toBeGreaterThan(520);
    expect(length).toBeLessThan(620);
    expect(w.toGoal!).toBeGreaterThan(length * 0.7);
    expect(w.toGoal!).toBeLessThan(length * 1.05);
    let last = -1;
    for (const [x, z] of ROUTE) {
      const at = [0, 1, -1, 2, -2].flatMap((dx) => [0, 1, -1, 2, -2].map((dz) => walk(x + dx, z + dz))).find((d) => d < Infinity)!;
      expect(at, `corner ${x}, ${z}`).toBeGreaterThan(last);
      last = at;
    }
  });

  it('cannot be passed without going through every street of the route', () => {
    ROUTE.slice(1).forEach(([x, z], i) => {
      const [px, pz] = ROUTE[i], along = z === pz, deep = i === 2 ? 41 : 10.6; // The lower row has yards one can walk through on both sides.
      // Somewhere clear of the yards and lots beside it.
      const cut = [0.5, 0.2, 0.25, 0.3, 0.35, 0.4, 0.6, 0.65, 0.7, 0.75, 0.8].some((t) => {
        const wall = { kind: 'box' as const, x: px + (x - px) * t, z: pz + (z - pz) * t, hx: along ? 1 : 10.6, hz: along ? deep : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
        return new NavGrid(MERCY_GAP.bounds, [...solid, wall]).distancesTo(ROUTE.at(-1)![0], ROUTE.at(-1)![1])(start.x, start.z) === Infinity;
      });
      expect(cut, `street ${i + 1}`).toBe(true);
    });
  });

  it('is shut in all round', () => {
    const { x0, z0, x1, z1 } = MERCY_GAP.bounds, out: string[] = [];
    for (let x = x0 + 0.5; x < x1; x++) for (let z = z0 + 0.5; z < z1; z++) if ((x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) && x < 186 && walk(x, z) < Infinity) out.push(`${x}, ${z}`);
    for (const [x, z] of [[-60, 0], [70, 0], [48, -62], [-72, -62], [50, -112], [-4, -162], [130, -162], [88, -208]]) if (walk(x, z) < Infinity) out.push(`behind what shuts the street at ${x}, ${z}`);
    expect(out).toEqual([]);
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...MERCY_GAP.weapons, ...MERCY_GAP.throwables, ...MERCY_GAP.items, ...MERCY_GAP.zombies, ...MERCY_GAP.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} near ${near.map((c) => `${c.x},${c.z}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('puts nothing inside a building or in the woods', () => {
    const bad = MERCY_GAP.props.filter((o) => {
      const c = propCollider(o), r = Math.min(...PROPS[o.prop].size) / 2;
      return MERCY_GAP.buildings.some((b) => distanceTo(c, Math.min(b.x1, Math.max(b.x0, o.x)), Math.min(b.z1, Math.max(b.z0, o.z))) < -0.15 || inside(b, o.x, o.z, -r + 0.1));
    }).map((o) => `${o.prop} ${o.x}, ${o.z}`);
    // The trains and what shuts a street may reach in among the trees.
    const lost = MERCY_GAP.props.filter((o) => MERCY_GAP.wild!.some((r) => inside(r, o.x, o.z))).map((o) => `${o.prop} ${o.x}, ${o.z} in the woods`);
    expect([...bad, ...lost]).toEqual([]);
  });

  it('keeps barrels off the start, the pickups and the zombies', () => {
    const rest = buildColliders({ ...MERCY_GAP, props: MERCY_GAP.props.filter((o) => !explosive(o.prop)) }), bad: string[] = [];
    for (const o of MERCY_GAP.props.filter((o) => explosive(o.prop))) {
      const r = PROPS[o.prop].size[0] / 2, near = (list: readonly { x: number; z: number }[], gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < r + gap);
      if (rest.some((c) => distanceTo(c, o.x, o.z) < r) || near([...MERCY_GAP.items, ...MERCY_GAP.weapons, ...MERCY_GAP.throwables], PLAYER.radius + 0.3) || near(MERCY_GAP.zombies, 0.6) || near([start], 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    }
    expect(bad).toEqual([]);
  });

  it('has no alligators or deer, and sends no bloaters beyond those that are placed', () => {
    const kinds = new Set(MERCY_GAP.zombies.map((z) => z.zombie));
    for (const kind of ['gator', 'deer'] as const) { expect(kinds.has(kind)).toBe(false); expect(MERCY_GAP.without).toContain(kind); }
    expect(MERCY_GAP.without).toContain('bloater');
  });

  it('leaves a way round the acid of every bloater, also when it burst a few steps from where it stood', () => {
    const goal = ROUTE.at(-1)!, shut: string[] = [], bloaters = MERCY_GAP.zombies.filter((z) => z.zombie === 'bloater');
    expect(bloaters.length).toBeGreaterThan(4);
    for (const b of bloaters) for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) {
      const x = b.x + dx, z = b.z + dz, half = PUDDLE.radius;
      if (walk(x, z) === Infinity) continue;
      const acid = { kind: 'box' as const, x, z, hx: half, hz: half, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      if (new NavGrid(MERCY_GAP.bounds, [...solid, acid]).distancesTo(goal[0], goal[1])(start.x, start.z) === Infinity) shut.push(`${x}, ${z}`);
    }
    expect(shut).toEqual([]);
  }, 60_000);

  it('is not beaten by walking into the gas station, which holds a boss', () => {
    const v = new World(EMPTY);
    v.kills = 10_000;
    v.player.x = 180; v.player.z = -208;
    for (let i = 0; i < 400; i++) v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60);
    expect(v.player.x).toBeGreaterThan(191);
    expect(v.beaten).toBe(false);
    expect(v.pumper).toBeTruthy();
  });

  it.each(['walker', 'runner', 'brute', 'bloater', 'matron', 'dog'] as const)('lets a %s walk from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: { x: number; z: number }) => { const d = v.nav.distanceAt(z.x, z.z); return d > 10 && d < 110; };
    // The long streets count their middle as a corner too.
    const corners = ROUTE.slice(1, -1).flatMap((c, i) => [[(c[0] + ROUTE[i][0]) / 2, (c[1] + ROUTE[i][1]) / 2], c]);
    for (const corner of corners) {
      const near = MERCY_GAP.spawns.filter((s) => Math.hypot(s.x - corner[0], s.z - corner[1]) < 34);
      const v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 } });
      const from = v.nav.distancesTo(corner[0], corner[1]);
      // The slowest need a minute for this far.
      near.filter((s) => from(s.x, s.z) < 85).forEach((s) => v.addZombie(kind, s.x, s.z));
      v.step(NO_INPUT, 1 / 30);
      for (let t = 0; t < 80 && v.zombies.some((z) => far(v, z)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 120_000);
});
