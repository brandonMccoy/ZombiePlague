import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS } from '../src/data/props';
import { FOREST, ROUTE } from '../src/data/forest';
import { WAY_OUT } from '../src/data/wayout';
import { creekAt, insideWoods } from '../src/data/woods';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo, raycast, resolveCircle } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World } from '../src/sim/world';

const woods = FOREST.woods!, solid = buildColliders(FOREST), start = FOREST.start;
const EMPTY = { ...FOREST, zombies: [], spawns: [] };

describe('the burning woods', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('is as long a walk as the first level', () => {
    const first = new World({ ...WAY_OUT, zombies: [], spawns: [] }).toGoal!;
    expect(w.toGoal! / first).toBeGreaterThan(0.92);
    expect(w.toGoal! / first).toBeLessThan(1.12);
  });

  it('has one way through', () => {
    // A wall across any stretch of the trail shuts the level.
    for (let i = 2; i < ROUTE.length - 2; i++) {
      const [px, pz] = ROUTE[i - 1], [x, z] = ROUTE[i], cx = (px + x) / 2, cz = (pz + z) / 2, long = Math.hypot(x - px, z - pz);
      const wall = { kind: 'box' as const, x: cx, z: cz, hx: 1.2, hz: 11, cos: (x - px) / long, sin: -(z - pz) / long, low: false, surface: 'brick' as const };
      const to = new NavGrid(FOREST.bounds, [...solid, wall]).distancesTo(ROUTE.at(-1)![0], ROUTE.at(-1)![1]);
      expect(to(start.x, start.z), `stretch ${i} at ${cx}, ${cz}`).toBe(Infinity);
    }
  }, 30_000);

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...FOREST.weapons, ...FOREST.throwables, ...FOREST.items, ...FOREST.zombies, ...FOREST.spawns].flatMap((o) => {
      const room = 'zombie' in o ? ZOMBIES[o.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, o.x, o.z) < room);
      return walk(o.x, o.z) === Infinity || near.length ? [`${JSON.stringify(o)} near ${near.map((c) => `${c.kind} ${c.x},${c.z}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('keeps matrons and bloaters out, and alligators in water with room to swim', () => {
    expect(FOREST.without).toEqual(expect.arrayContaining(['matron', 'bloater']));
    expect(FOREST.zombies.filter((z) => ['matron', 'bloater', 'crawler'].includes(z.zombie))).toEqual([]);
    const gators = FOREST.zombies.filter((z) => z.zombie === 'gator');
    expect(gators.length).toBeGreaterThan(5);
    for (const g of gators) expect(creekAt(woods, g.x, g.z), `${g.x}, ${g.z}`).toBeGreaterThan(2);
  });

  it('keeps creeks and the bridge clear of anything solid', () => {
    const bad = FOREST.props.filter((o) => (PROPS[o.prop] as { solid?: false }).solid !== false && (creekAt(woods, o.x, o.z) > -PROPS[o.prop].size[0] / 2 || o.x > woods.bridge.x - 8));
    expect(bad).toEqual([]);
  });

  it('leaves no gap beside a prop that a body could be wedged into', () => {
    const tight: string[] = [];
    const wood = solid.find((c) => c.kind === 'woods')!;
    for (const o of FOREST.props) {
      const c = solid.find((s) => s.x === o.x && s.z === o.z && s.kind !== 'woods');
      if (!c) continue;
      // Metres between it and the trees, at the closest.
      let gap = Infinity;
      for (let dx = -8; dx <= 8; dx += 0.25) for (let dz = -8; dz <= 8; dz += 0.25) {
        const x = o.x + dx, z = o.z + dz, a = distanceTo(c, x, z), b = distanceTo(wood, x, z);
        if (a > 0 && b > 0) gap = Math.min(gap, a + b);
      }
      if (gap > 0.4 && gap < 1) tight.push(`${o.prop} ${o.x}, ${o.z}: ${gap.toFixed(2)}`);
    }
    expect(tight).toEqual([]);
  });

  it('keeps what explodes off the start, the pickups and the zombies', () => {
    const things = [...FOREST.items, ...FOREST.weapons, ...FOREST.throwables], bad: string[] = [];
    for (const o of FOREST.props.filter((o) => explosive(o.prop))) {
      const r = PROPS[o.prop].size[0] / 2, near = (list: readonly { x: number; z: number }[], gap: number) => list.some((s) => Math.hypot(s.x - o.x, s.z - o.z) < r + gap);
      if (near(things, PLAYER.radius + 0.3) || near(FOREST.zombies, 0.6) || near([start], 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    }
    expect(bad).toEqual([]);
  });

  it('holds bodies and bullets at the trees, but lets bullets out over the river', () => {
    const at = { x: -30, z: 0 };
    resolveCircle(solid, at, 0.4);
    expect(insideWoods(woods, at.x, at.z)).toBeGreaterThan(0.39);
    expect(raycast(solid, 0, 0, 0, 1, 60)).toBeCloseTo(12, 0);
    expect(raycast(solid, 125, -229, 1, 0, 30)).toBe(30);
    const bank = { x: 137, z: -219.4 };
    resolveCircle(solid, bank, 0.4);
    expect(bank.x).toBeLessThan(136.1);
  });

  it('cannot be left by pushing against the edge anywhere', () => {
    const v = new World(EMPTY);
    v.player.invulnerable = 1e9;
    let a = 1;
    for (let i = 0; i < 24000; i++) {
      if (i % 40 === 0) a = (a * 16807) % 2147483647;
      if (i % 800 === 0) { const [x, z] = ROUTE[(i / 800) % (ROUTE.length - 1)]; v.player.x = x; v.player.z = z; }
      v.step({ ...NO_INPUT, moveX: Math.sin(a), moveZ: Math.cos(a), dodge: i % 90 === 0 }, 1 / 60);
      v.beaten = false;
      const { x, z } = v.player;
      expect(Math.max(insideWoods(woods, x, z), x > 135 ? 1 : -1), `${x}, ${z}`).toBeGreaterThan(0);
    }
  }, 60_000);

  it('is not beaten by setting foot on the bridge any more, because something waits there', () => {
    const v = new World(EMPTY);
    v.player.x = 131; v.player.z = -229;
    v.step(NO_INPUT, 1 / 60);
    for (let i = 0; i < 400; i++) v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60);
    expect(v.player.x).toBeGreaterThan(150);
    expect(v.beaten || v.won).toBe(false);
    expect(v.toGoal).toBe(0);
  });

  it.each(['walker', 'runner', 'brute', 'dog', 'deer'] as const)('lets a %s walk from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: { x: number; z: number }) => { const d = v.nav.distanceAt(z.x, z.z); return d > 11 && d < 90; };
    for (const corner of ROUTE.slice(1, -1)) {
      const near = FOREST.spawns.filter((s) => Math.hypot(s.x - corner[0], s.z - corner[1]) < 34), v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 } });
      near.forEach((s) => v.addZombie(kind, s.x, s.z));
      v.step(NO_INPUT, 1 / 30);
      for (let i = 0; i < 2100 && v.zombies.some((z) => far(v, z)); i++) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 120_000);
});
