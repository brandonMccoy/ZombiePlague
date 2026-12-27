import { describe, expect, it } from 'vitest';
import { within, type LevelDef } from '../src/data/level';
import { looksUp, MIDTOWN, OPENING, ROUTE, skipTo } from '../src/data/midtown';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS, type PropDef } from '../src/data/props';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type Zombie } from '../src/sim/world';

const solid = buildColliders(MIDTOWN), { start, plaza } = MIDTOWN;
const EMPTY: LevelDef = { ...MIDTOWN, zombies: [], spawns: [], jumpers: [], opening: undefined };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);
const size = (o: { prop: keyof typeof PROPS; rot?: number }) => { const [a, b] = PROPS[o.prop].size, t = ((o.rot ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); return [(c * a + s * b) / 2, (s * a + c * b) / 2]; };

describe('the city center', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('has one way through, about as long as the first level, with no shortcut past a corner', () => {
    expect(length).toBeGreaterThan(520);
    expect(length).toBeLessThan(640);
    let last = -1;
    for (const [x, z] of ROUTE) { const at = walk(x, z); expect(at, `corner ${x}, ${z}`).toBeGreaterThan(last); expect(at).toBeLessThan(Infinity); last = at; }
  });

  it('cannot be passed without going through every street of the route', () => {
    // The first is the square, which is as wide as it is long.
    ROUTE.slice(2).forEach(([x, z], i) => {
      const [px, pz] = ROUTE[i + 1], along = Math.abs(z - pz) < 1;
      const cut = [0.3, 0.5, 0.8].some((t) => {
        const wall = { kind: 'box' as const, x: px + (x - px) * t, z: pz + (z - pz) * t, hx: along ? 1 : 11.5, hz: along ? 11.5 : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
        return new NavGrid(MIDTOWN.bounds, [...solid, wall]).distancesTo(ROUTE.at(-1)![0], ROUTE.at(-1)![1])(start.x, start.z) === Infinity;
      });
      expect(cut, `street ${i + 2}`).toBe(true);
    });
  });

  it('is shut where the streets go on', () => {
    for (const [x, z] of [[0, 20.6], [-15.5, -60], [-12, -92], [181, -92], [51, -176]]) expect(walk(x, z), `${x}, ${z}`).toBe(Infinity);
  });

  it('leaves every pickup, zombie, spawn and jumper in the open, and within reach', () => {
    const lost = [...MIDTOWN.weapons, ...MIDTOWN.throwables, ...MIDTOWN.items, ...MIDTOWN.zombies, ...MIDTOWN.spawns, ...MIDTOWN.jumpers!].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} near ${near.map((c) => `${c.x.toFixed(1)},${c.z.toFixed(1)}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('puts no prop inside a building', () => {
    const walls = buildColliders({ ...MIDTOWN, props: [] }), bad = MIDTOWN.props.filter((o) => {
      if (['taxijam', 'scaffoldfall', 'screenfall', 'roadblock', 'barricade', 'dumpster'].includes(o.prop)) return false;
      const [hx, hz] = size(o);
      return [-1, 1].some((i) => [-1, 1].some((j) => walls.some((c) => distanceTo(c, o.x + i * (hx - 0.15), o.z + j * (hz - 0.15)) < 0)));
    }).map((o) => `${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('keeps solid things apart, and barrels off the start, the pickups and the zombies', () => {
    const things = MIDTOWN.props.filter((o) => (PROPS[o.prop] as PropDef).solid !== false), bad: string[] = [], near = (list: readonly { x: number; z: number }[], o: { x: number; z: number }, gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < gap);
    things.forEach((a, i) => things.slice(i + 1).forEach((b) => {
      const [ax, az] = size(a), [bx, bz] = size(b), deep = Math.min(ax + bx - Math.abs(a.x - b.x), az + bz - Math.abs(a.z - b.z));
      if (deep > 0.5 && !['barricade', 'dumpster', 'taxijam', 'scaffoldfall', 'screenfall', 'roadblock'].includes(b.prop)) bad.push(`${a.prop} ${a.x}, ${a.z} and ${b.prop} ${b.x}, ${b.z}`);
    }));
    for (const o of things.filter((o) => explosive(o.prop))) if (near([...MIDTOWN.items, ...MIDTOWN.weapons, ...MIDTOWN.throwables], o, 0.4 + PLAYER.radius + 0.3) || near(MIDTOWN.zombies, o, 0.9) || near([start], o, 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('leaves the plaza to the boss', () => {
    for (const o of [...MIDTOWN.props, ...MIDTOWN.zombies, ...MIDTOWN.spawns, ...MIDTOWN.jumpers!]) expect(within(plaza!.lot, o.x, o.z), JSON.stringify(o)).toBe(false);
  });

  it('has everybody who belongs here, and nobody who was left out', () => {
    const kinds = new Set(MIDTOWN.zombies.map((z) => z.zombie));
    for (const kind of ['walker', 'runner', 'brute', 'dog', 'riot', 'mascot', 'vendor', 'courier'] as const) expect(kinds.has(kind), kind).toBe(true);
    for (const kind of ['matron', 'deer', 'gator', 'roaches'] as const) { expect(kinds.has(kind)).toBe(false); expect(MIDTOWN.without).toContain(kind); }
  });

  it.each(['walker', 'riot', 'mascot', 'vendor', 'courier'] as const)('lets a %s get from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: Zombie) => { const d = v.nav.distanceAt(z.x, z.z); return d > 12 && d < 110; };
    for (const corner of ROUTE.slice(1, -1).flatMap((c, i) => [[(c[0] + ROUTE[i][0]) / 2, (c[1] + ROUTE[i][1]) / 2], c])) {
      const v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 } }), from = v.nav.distancesTo(corner[0], corner[1]);
      for (const s of MIDTOWN.spawns) if (Math.hypot(s.x - corner[0], s.z - corner[1]) < 34 && from(s.x, s.z) < 85) v.addZombie(kind, s.x, s.z);
      v.step(NO_INPUT, 1 / 30);
      const close = new Set<number>();
      for (let t = 0; t < 90 && v.zombies.some((z) => !close.has(z.id)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); for (const z of v.zombies) if (!far(v, z)) close.add(z.id); }
      for (const z of v.zombies) if (!close.has(z.id)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 180_000);
});

describe('the way ahead', () => {
  it('is as long as the walk to the plaza', () => {
    const left = new World({ ...MIDTOWN, opening: undefined }).toGoal!;
    expect(left).toBeGreaterThan(400);
    expect(left).toBeLessThan(900);
  });
});

describe('the opening', () => {
  it('holds everything still, and then lets go', () => {
    const v = new World(MIDTOWN);
    expect(v.opening).toBe(0);
    for (let t = 0; t < OPENING.ends - 0.1; t += 1 / 60) v.step({ ...NO_INPUT, moveZ: -1, fire: true }, 1 / 60);
    expect([v.player.x, v.player.z]).toEqual([start.x, start.z]);
    for (let i = 0; i < 40; i++) v.step({ ...NO_INPUT, moveZ: -1 }, 1 / 60);
    expect(v.opening).toBe(null);
    expect(v.player.z).toBeLessThan(start.z - 0.5);
  });

  it('can be skipped, and is not shown on a start at the boss', () => {
    const v = new World(MIDTOWN);
    for (let t = 0; t < 6; t += 1 / 60) v.step(NO_INPUT, 1 / 60);
    v.step({ ...NO_INPUT, dodge: true }, 1 / 60);
    expect(v.opening).toBeCloseTo(OPENING.down, 1);
    // Halfway up, the camera goes back down from where it is.
    for (let t = 0; t < 4.2; t += 0.1) expect(looksUp(skipTo(t))).toBeCloseTo(looksUp(t), 5);
    expect(new World(MIDTOWN, 1, null, true).opening).toBe(null);
  });
});
