import { describe, expect, it } from 'vitest';
import { CLIMB, GARAGE, PITCH } from '../src/data/garage';
import { deckAt, floorOf, heightAt, within, type Rect } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS, type PropDef } from '../src/data/props';
import { ROUTE, WAY_OUT } from '../src/data/wayout';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type PlayerInput } from '../src/sim/world';

const solid = buildColliders(GARAGE), { start } = GARAGE, storeys = GARAGE.storeys!, goal = GARAGE.goal as Extract<typeof GARAGE.goal, { reach: unknown }>;
const EMPTY = { ...GARAGE, zombies: [], spawns: [] };
const along = (way: readonly (readonly [x: number, z: number])[]) => way.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - way[i][0], z - way[i][1]), 0), length = CLIMB.reduce((sum, way) => sum + along(way), 0);
const top = { x: (goal.reach.x0 + goal.reach.x1) / 2, z: (goal.reach.z0 + goal.reach.z1) / 2 };
const grid = (colliders = solid, clearance?: number) => new NavGrid(GARAGE.bounds, colliders, clearance, storeys.ramps);
/** Metres from the west and the south edge of its floor, to find a place in garage.ts. */
const spot = (x: number, z: number) => `floor ${floorOf(GARAGE, x) + 1}, ${(x - PITCH * floorOf(GARAGE, x)).toFixed(1)} east, ${(-z).toFixed(1)} north`;

describe('the parking garage', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('is one building: every floor right above the last, and every ramp at the same place on both of its floors', () => {
    const { decks, ramps, pitch } = storeys, flat = (r: Rect) => [r.x0, r.x1].map((x) => +(x - pitch * floorOf(GARAGE, r.x0 + 1)).toFixed(6)).concat(r.z0, r.z1);
    for (const d of decks) expect(flat(d)).toEqual(flat(decks[0]));
    decks.slice(1).forEach((d, i) => expect(d.y - decks[i].y).toBeCloseTo(3.2));
    expect(ramps).toHaveLength((decks.length - 1) * 2);
    for (const r of ramps) {
      const other = ramps.find((o) => Math.abs(o.x0 - r.x0 - r.copy) < 1e-6 && o !== r)!;
      expect(flat(other)).toEqual(flat(r));
      expect([other.y0, other.y1, other.copy]).toEqual([r.y0, r.y1, -r.copy]);
      const floor = floorOf(GARAGE, r.x0);
      expect([r.y0, r.y1]).toEqual(r.copy > 0 ? [decks[floor + 1].y, decks[floor].y] : [decks[floor].y, decks[floor - 1].y]);
    }
  });

  it('is about as long a walk as the first level', () => {
    // Cutting every corner, and keeping to the middle of the way. A real walk is somewhere between.
    const first = new World({ ...WAY_OUT, zombies: [], spawns: [] }).toGoal! + along(ROUTE), here = w.toGoal! + length;
    expect(here / first).toBeGreaterThan(0.93);
    expect(here / first).toBeLessThan(1.07);
    expect(w.toGoal!).toBeLessThan(length);
  });

  it('has one way up: shut any stretch of it, and the roof is out of reach', () => {
    CLIMB.forEach((way, floor) => way.slice(1).forEach(([x, z], i) => {
      const [px, pz] = way[i], flat = z === pz, cx = way === CLIMB.at(-1) && i === 1 ? goal.gate!.x - 1.2 : (x + px) / 2, cz = (z + pz) / 2, street = z > 0 && pz > 0;
      const wall = { kind: 'box' as const, x: cx, z: cz, hx: flat ? 1 : 3.6, hz: street ? 9.6 : flat ? 3.8 : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      const copies = storeys.ramps.filter((r) => within(r, cx, cz)).map((r) => ({ ...wall, x: cx + r.copy }));
      expect(grid([...solid, wall, ...copies]).distancesTo(top.x, top.z)(start.x, start.z), `stretch ${i + 1} on floor ${floor + 1}`).toBe(Infinity);
    }));
  });

  it('leaves room to walk comfortably all the way up, not only to squeeze through', () => {
    const wide = grid(solid, 0.7).distancesTo(top.x, top.z)(start.x, start.z);
    expect(wide).toBeLessThan(w.toGoal! + 25);
  });

  it('climbs floor by floor, never by a step higher than a kerb', () => {
    const v = new World(EMPTY), { player: p } = v, seen: string[] = [];
    v.nav.distancesTo(top.x, top.z);
    const way = grid();
    way.setTarget(top.x, top.z);
    let last = heightAt(GARAGE, p.x, p.z) ?? 0.13;
    for (let i = 0; i < 12000 && !v.gates.way; i++) {
      const next = way.nextStep(p.x, p.z) ?? expect.fail(`lost at ${spot(p.x, p.z)}`), d = Math.hypot(next.x - p.x, next.z - p.z) || 1;
      v.step({ ...NO_INPUT, moveX: (next.x - p.x) / d, moveZ: (next.z - p.z) / d }, 1 / 60);
      p.health = 100;
      const h = heightAt(GARAGE, p.x, p.z) ?? 0.13, name = deckAt(GARAGE, p.x, p.z)?.name;
      expect(Math.abs(h - last), spot(p.x, p.z)).toBeLessThan(0.3);
      last = h;
      if (name && !seen.includes(name)) seen.push(name);
    }
    expect(seen).toEqual(['Level 1', 'Level 2', 'Level 3', 'Level 4', 'The roof']);
    // That is where the fight begins, see attendant.test.ts.
    expect(v.gates.way).toBeTruthy();
    expect(v.beaten).toBe(false);
  }, 60_000);

  it('takes everything on a ramp along when the player changes floors, both ways', () => {
    const v = new World(EMPTY), { player: p } = v, up = storeys.ramps[0], x = (up.x0 + up.x1) / 2, mid = (up.z0 + up.z1) / 2;
    p.x = x; p.z = mid;
    v.addZombie('walker', x - 1, up.z1 - 1); v.addZombie('walker', x, up.z1 + 4);
    v.pickups.push({ id: 900, kind: { item: 'medkit' }, x: x + 2, z: mid + 4, life: 60 });
    v.puddles.push({ id: 901, x: x + 2, z: up.z1 - 2, age: 0 });
    const go = (moveZ: number) => { const events: string[] = []; for (let i = 0; i < 30 && !events.includes('floor'); i++) { v.events = []; v.step({ ...NO_INPUT, moveZ }, 1 / 60); events.push(...v.events.map((e) => e.type)); } return events.includes('floor'); };
    const h = () => heightAt(GARAGE, p.x, p.z)!, before = h();
    expect(go(-1)).toBe(true);
    expect(floorOf(GARAGE, p.x)).toBe(1);
    expect(Math.abs(h() - before)).toBeLessThan(0.3);
    expect(v.zombies.map((z) => floorOf(GARAGE, z.x))).toEqual([1, 0]);
    expect([v.pickups.find((o) => o.id === 900)!, v.puddles[0]].map((o) => floorOf(GARAGE, o.x))).toEqual([1, 1]);
    expect(go(1)).toBe(true);
    expect(floorOf(GARAGE, p.x)).toBe(0);
    expect([v.pickups.find((o) => o.id === 900)!, v.puddles[0], v.zombies[0]].map((o) => floorOf(GARAGE, o.x))).toEqual([0, 0, 0]);
  });

  it.each([['up', 0, 1], ['down', 1, 0]] as const)('is no hiding place: zombies follow the player %s a ramp', (_, from, to) => {
    const at = (floor: number, n: number) => ({ x: PITCH * floor + 35, z: -n }), v = new World({ ...EMPTY, start: { ...at(to, to ? 33 : 9), facing: 0 } }), ramp = storeys.ramps.find((r) => floorOf(GARAGE, r.x0) === from)!, x = (ramp.x0 + ramp.x1) / 2;
    v.player.x = PITCH * to + 28.5; v.player.z = to ? -34 : -9;
    for (const kind of ['walker', 'runner', 'brute', 'matron', 'dog'] as const) v.addZombie(kind, from ? PITCH + 28.5 : x, from ? -34 : -9);
    for (let t = 0; t < 40 && v.zombies.some((z) => floorOf(GARAGE, z.x) !== to); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
    expect(v.zombies.filter((z) => floorOf(GARAGE, z.x) !== to).map((z) => `${z.kind} ${spot(z.x, z.z)}`)).toEqual([]);
  });

  it('has the zombies near both ends of a ramp there before the player changes floors, since both floors are seen', () => {
    const v = new World(GARAGE), up = storeys.ramps[0];
    v.player.x = (up.x0 + up.x1) / 2; v.player.z = (up.z0 + up.z1) / 2 + 2;
    v.step(NO_INPUT, 1 / 60);
    const floors = v.zombies.map((z) => floorOf(GARAGE, z.x));
    expect(floorOf(GARAGE, v.player.x)).toBe(0);
    expect(floors).toContain(0);
    expect(floors).toContain(1);
  });

  it('keeps matrons out', () => {
    expect(GARAGE.zombies.some((z) => z.zombie === 'matron')).toBe(false);
    expect(GARAGE.without).toContain('matron');
  });

  it('leaves nothing on the ground that shuts an aisle', () => {
    expect(GARAGE.zombies.some((z) => z.zombie === 'bloater')).toBe(false);
    expect([...GARAGE.props, ...storeys.below].filter((o) => (PROPS[o.prop] as PropDef).fires || (PROPS[o.prop] as PropDef).explodes?.ground)).toEqual([]);
    const v = new World({ ...GARAGE, zombies: [], headStart: 900 }), kinds = new Set<string>();
    for (let t = 0; t < 240; t += 1 / 20) { v.player.health = 100; v.step(NO_INPUT, 1 / 20); for (const z of v.zombies) kinds.add(z.kind); if (v.zombies.length > 12) v.zombies = []; }
    expect(kinds.size).toBeGreaterThan(3);
    expect(kinds).not.toContain('bloater');
    expect(kinds).not.toContain('matron');
  }, 60_000);

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...GARAGE.weapons, ...GARAGE.throwables, ...GARAGE.items, ...GARAGE.zombies, ...GARAGE.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${'zombie' in t ? t.zombie : JSON.stringify(t)} ${spot(t.x, t.z)} near ${near.map((c) => spot(c.x, c.z)).join(' ')}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('keeps barrels off the start, the pickups and the zombies', () => {
    const rest = buildColliders({ ...GARAGE, props: GARAGE.props.filter((o) => !explosive(o.prop)) }), bad: string[] = [];
    for (const o of GARAGE.props.filter((o) => explosive(o.prop))) {
      const r = PROPS[o.prop].size[0] / 2, near = (list: readonly { x: number; z: number }[], gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < r + gap);
      if (rest.some((c) => distanceTo(c, o.x, o.z) < r) || near([...GARAGE.items, ...GARAGE.weapons, ...GARAGE.throwables], PLAYER.radius + 0.3) || near(GARAGE.zombies, 0.6) || near([start], 10)) bad.push(`${o.prop} ${spot(o.x, o.z)}`);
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
        if (h === null && (v.player.z < 0 || v.player.x > 70)) expect.fail(`fell at ${v.player.x}, ${v.player.z}`);
      }
    }
  }, 60_000);

  it('lands what is thrown over the edge on the floor it came from', () => {
    const v = new World(EMPTY), { player: p } = v;
    for (const [x, z, ax, az] of [[PITCH + 12, -5.9, 0, 1], [PITCH * 2 + 7, -36, -1, 0], [PITCH * 3 + 36, -20, 1, 0], [PITCH * 2 + 35, -36.8, 0, -1]] as const) {
      p.x = x; p.z = z; p.throwables.frag = 2; p.aiming = null;
      v.step({ ...NO_INPUT, aimThrow: true, throwAt: { x: ax * 10, z: az * 10 } }, 1 / 60);
      const spot = v.landing()!;
      expect(Math.abs((heightAt(GARAGE, spot.x, spot.z) ?? -99) - heightAt(GARAGE, x, z)!), `from ${x}, ${z}`).toBeLessThan(1);
    }
  });

  it('is no refuge between two parked cars', () => {
    // Where walkers cannot fit they come to the mouth of the gap, instead of standing about.
    const v = new World(EMPTY), hide = GARAGE.props.filter((o) => o.z < 0 && PROPS[o.prop].size[0] === 4.3).map((o) => ({ x: o.x + 1.35, z: o.z })).filter((s) => !v.nav.isOpen(s.x, s.z) && solid.every((c) => distanceTo(c, s.x, s.z) > 0.36))
      // Behind the wire nobody gets in.
      .filter((s) => !GARAGE.props.some((o) => o.prop === 'wirewall' && Math.hypot(o.x - s.x, o.z - s.z) < 7)).slice(0, 12);
    expect(hide.length).toBeGreaterThan(5);
    for (const s of hide) {
      v.player.x = s.x; v.player.z = s.z; v.step(NO_INPUT, 1 / 60);
      expect(v.nav.distanceAt(start.x, start.z), `from ${s.x}, ${s.z}`).toBeLessThan(Infinity);
    }
  });

  it('shuts the arena behind the player on the roof and nowhere else', () => {
    const v = new World(EMPTY), { player: p } = v;
    p.x = 7; p.z = -34; // On the lowest floor, under the goal.
    for (let i = 0; i < 300; i++) v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60);
    expect(v.gates.way).toBeFalsy();
    p.x = PITCH * 4 + 15; p.z = -33.6;
    for (let i = 0; i < 300 && !v.gates.way; i++) v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60);
    expect(v.gates.way).toBeTruthy();
    expect(v.beaten).toBe(false);
  });

  it.each(['walker', 'runner', 'brute', 'matron', 'dog'] as const)('lets a %s walk from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: { x: number; z: number }) => { const d = v.nav.distanceAt(z.x, z.z); return d > 10 && d < 90; };
    for (const corner of CLIMB.flatMap((way) => way.slice(1, -1))) {
      const to = w.nav.distancesTo(corner[0], corner[1]), near = GARAGE.spawns.filter((s) => to(s.x, s.z) < 60);
      const v = new World({ ...EMPTY, start: { x: corner[0], z: corner[1], facing: 0 } });
      near.forEach((s) => v.addZombie(kind, s.x, s.z));
      v.step(NO_INPUT, 1 / 30);
      for (let t = 0; t < 70 && v.zombies.some((z) => far(v, z)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${spot(z.x, z.z)} on the way to ${spot(...corner)}`);
    }
    expect(stuck).toEqual([]);
  }, 60_000);
});
