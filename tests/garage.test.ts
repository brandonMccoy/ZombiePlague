import { describe, expect, it } from 'vitest';
import { CLIMB, GARAGE } from '../src/data/garage';
import { deckAt, heightAt } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS } from '../src/data/props';
import { ROUTE, WAY_OUT } from '../src/data/wayout';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const solid = buildColliders(GARAGE), { start } = GARAGE, storeys = GARAGE.storeys!, goal = GARAGE.goal as Extract<typeof GARAGE.goal, { reach: unknown }>;
const EMPTY = { ...GARAGE, zombies: [], spawns: [] };
const along = (way: typeof CLIMB) => way.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - way[i][0], z - way[i][1]), 0), length = along(CLIMB);
const top = { x: (goal.reach.x0 + goal.reach.x1) / 2, z: (goal.reach.z0 + goal.reach.z1) / 2 };

describe('the parking garage', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('is about as long a walk as the first level', () => {
    // Cutting every corner, and keeping to the middle of the way. A real walk is somewhere between.
    const first = new World({ ...WAY_OUT, zombies: [], spawns: [] }).toGoal! + along(ROUTE), here = w.toGoal! + length;
    expect(here / first).toBeGreaterThan(0.93);
    expect(here / first).toBeLessThan(1.07);
    expect(w.toGoal!).toBeLessThan(length);
  });

  it('has one way up: shut any stretch of it, and the roof is out of reach', () => {
    CLIMB.slice(1).forEach(([x, z], i) => {
      const [px, pz] = CLIMB[i], flat = z === pz, street = i === 0, cx = (x + px) / 2, cz = street ? 9.2 : (z + pz) / 2;
      const wall = { kind: 'box' as const, x: cx, z: cz, hx: flat ? 1 : 4.3, hz: street ? 9.6 : flat ? 5.3 : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      const to = new NavGrid(GARAGE.bounds, [...solid, wall]).distancesTo(top.x, top.z);
      expect(to(start.x, start.z), `stretch ${i + 1} at ${cx}, ${cz}`).toBe(Infinity);
    });
  });

  it('leaves room to walk comfortably all the way up, not only to squeeze through', () => {
    const wide = new NavGrid(GARAGE.bounds, solid, 0.7).distancesTo(top.x, top.z)(start.x, start.z);
    expect(wide).toBeLessThan(w.toGoal! + 25);
  });

  it('climbs floor by floor, never by a step higher than a kerb', () => {
    const seen: string[] = [];
    let { x, z } = start, last = heightAt(GARAGE, x, z) ?? 0.13;
    w.nav.distancesTo(top.x, top.z);
    for (let i = 0; i < 2000 && Math.hypot(x - top.x, z - top.z) > 1.5; i++) {
      const next = w.nav.nextStep(x, z)!;
      x = next.x; z = next.z;
      const h = heightAt(GARAGE, x, z) ?? 0.13, name = deckAt(GARAGE, x, z)?.name;
      expect(Math.abs(h - last), `${x}, ${z}`).toBeLessThan(0.3);
      last = h;
      if (name && !seen.includes(name)) seen.push(name);
    }
    expect(seen).toEqual(['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'The roof']);
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...GARAGE.weapons, ...GARAGE.throwables, ...GARAGE.items, ...GARAGE.zombies, ...GARAGE.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} north ${(-t.z % 50).toFixed(1)} near ${near.map((c) => `${c.x.toFixed(1)},${(-c.z % 50).toFixed(1)}`).join(' ')}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('keeps barrels off the start, the pickups and the zombies', () => {
    const rest = buildColliders({ ...GARAGE, props: GARAGE.props.filter((o) => !explosive(o.prop)) }), bad: string[] = [];
    for (const o of GARAGE.props.filter((o) => explosive(o.prop))) {
      const r = PROPS[o.prop].size[0] / 2, near = (list: readonly { x: number; z: number }[], gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < r + gap);
      if (rest.some((c) => distanceTo(c, o.x, o.z) < r) || near([...GARAGE.items, ...GARAGE.weapons, ...GARAGE.throwables], PLAYER.radius + 0.3) || near(GARAGE.zombies, 0.6) || near([start], 10)) bad.push(`${o.prop} ${o.x}, ${-o.z % 50} on ${Math.floor(-o.z / 50)}`);
    }
    expect(bad).toEqual([]);
  });

  it('lets nobody fall, walking, rolling or thrown aside', () => {
    const v = new World(EMPTY);
    let turn = 1;
    const rnd = () => (turn = (turn * 16807) % 2147483647) / 2147483647;
    const spots = [...storeys.ramps, ...storeys.decks].flatMap((r) => Array.from({ length: 14 }, () => ({ x: r.x0 + 1 + rnd() * (r.x1 - r.x0 - 2), z: r.z0 + 1 + rnd() * (r.z1 - r.z0 - 2) }))).filter((s) => v.nav.isOpen(s.x, s.z));
    for (const s of spots) {
      v.player.x = s.x; v.player.z = s.z;
      const a = rnd() * 6.28, input: PlayerInput = { ...NO_INPUT, moveX: Math.sin(a), moveZ: Math.cos(a), dodge: true };
      for (let i = 0; i < 260; i++) {
        v.step(input, 1 / 60);
        const h = heightAt(GARAGE, v.player.x, v.player.z);
        if (h === null && v.player.z < 0) expect.fail(`fell at ${v.player.x}, ${v.player.z}`);
      }
    }
  }, 60_000);

  it('lands what is thrown over the edge on the floor it came from', () => {
    const v = new World(EMPTY), { player: p } = v;
    for (const [x, z, ax, az] of [[27, -52, 0, 1], [30, -80, 0, -1], [2, -110, -1, 0], [2, -90, -1, 0], [4, -90, 1, 0], [42, -40, -1, 0]] as const) {
      p.x = x; p.z = z; p.throwables.frag = 2; p.aiming = null;
      v.step({ ...NO_INPUT, aimThrow: true, throwAt: { x: ax * 10, z: az * 10 } }, 1 / 60);
      const spot = v.landing()!;
      expect(Math.abs((heightAt(GARAGE, spot.x, spot.z) ?? -99) - heightAt(GARAGE, x, z)!), `from ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('is no refuge between two parked cars', () => {
    // Where walkers cannot fit they come to the mouth of the gap, instead of standing about.
    const v = new World(EMPTY), hide = GARAGE.props.filter((o) => o.z < 0 && PROPS[o.prop].size[0] === 4.3).map((o) => ({ x: o.x + 1.35, z: o.z })).filter((s) => !v.nav.isOpen(s.x, s.z) && solid.every((c) => distanceTo(c, s.x, s.z) > 0.36)).slice(0, 12);
    expect(hide.length).toBeGreaterThan(5);
    for (const s of hide) {
      v.player.x = s.x; v.player.z = s.z; v.step(NO_INPUT, 1 / 60);
      expect(v.nav.distanceAt(start.x, start.z), `from ${s.x}, ${s.z}`).toBeLessThan(Infinity);
    }
  });

  it('is beaten on the roof and nowhere else', () => {
    const v = new World(EMPTY), { player: p } = v;
    p.x = 50; p.z = -240;
    for (let i = 0; i < 200; i++) v.step({ ...NO_INPUT, moveZ: -1 }, 1 / 60);
    expect(v.beaten).toBe(false);
    p.x = 43; p.z = -260;
    for (let i = 0; i < 200 && !v.beaten; i++) v.step({ ...NO_INPUT, moveX: -1 }, 1 / 60);
    expect(v.beaten).toBe(true);
  });

  it.each(['walker', 'runner', 'brute', 'matron', 'dog'] as const)('lets a %s walk from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: { x: number; z: number }) => { const d = v.nav.distanceAt(z.x, z.z); return d > 10 && d < 90; };
    for (const corner of CLIMB.slice(1, -1)) {
      const to = w.nav.distancesTo(corner[0], corner[1]), near = GARAGE.spawns.filter((s) => to(s.x, s.z) < 60);
      const v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 } });
      near.forEach((s) => v.addZombie(kind, s.x, s.z));
      v.step(NO_INPUT, 1 / 30);
      for (let t = 0; t < 70 && v.zombies.some((z) => far(v, z)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 60_000);
});
