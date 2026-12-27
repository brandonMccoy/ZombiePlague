import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS, type PropDef } from '../src/data/props';
import { DEN } from '../src/data/ratden';
import { ROUTE, UNDERCITY } from '../src/data/undercity';
import { ZOMBIES, type ZombieDef, type ZombieId } from '../src/data/zombies';
import { within } from '../src/data/level';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type Zombie } from '../src/sim/world';

const solid = buildColliders(UNDERCITY), start = UNDERCITY.start, { tunnels, channels, grates } = UNDERCITY.sewer!;
const EMPTY = { ...UNDERCITY, zombies: [], spawns: [] };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);
const open = (x: number, z: number) => tunnels.some((r) => within(r, x, z));

describe('the sewers', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('has one way through, about as long as the other levels, with no shortcut past a corner', () => {
    expect(length).toBeGreaterThan(520);
    expect(length).toBeLessThan(620);
    expect(w.toGoal!).toBeGreaterThan(length * 0.7);
    expect(w.toGoal!).toBeLessThan(length * 1.05);
    let last = -1;
    for (const [x, z] of ROUTE) { const at = walk(x, z); expect(at, `corner ${x}, ${z}`).toBeGreaterThan(last); expect(at).toBeLessThan(Infinity); last = at; }
  });

  it('cannot be passed without going through every tunnel of the route', () => {
    ROUTE.slice(1).forEach(([x, z], i) => {
      const [px, pz] = ROUTE[i], along = z === pz;
      const cut = [0.2, 0.5, 0.8].some((t) => {
        const wall = { kind: 'box' as const, x: px + (x - px) * t, z: pz + (z - pz) * t, hx: along ? 1 : 6.6, hz: along ? 6.6 : 1, cos: 1, sin: 0, low: false, surface: 'brick' as const };
        return new NavGrid(UNDERCITY.bounds, [...solid, wall]).distancesTo(ROUTE.at(-1)![0], ROUTE.at(-1)![1])(start.x, start.z) === Infinity;
      });
      expect(cut, `tunnel ${i + 1}`).toBe(true);
    });
  });

  it('is shut where the old tunnels went on', () => {
    for (const [x, z] of [[-18, 0], [82, 0], [64, -74], [-30, -56], [-30, -112], [94, -112], [76, -184], [166, -166], [150, -100]]) { expect(open(x, z)).toBe(true); expect(walk(x, z), `${x}, ${z}`).toBe(Infinity); }
  });

  it('is laid out on whole metres, with channels and grates inside the tunnels', () => {
    for (const r of [...tunnels, ...channels]) for (const v of Object.values(r)) expect(Number.isInteger(v)).toBe(true);
    for (const r of channels) for (let x = r.x0 + 0.5; x < r.x1; x++) for (let z = r.z0 + 0.5; z < r.z1; z++) expect(open(x, z), `channel at ${x}, ${z}`).toBe(true);
    for (const o of grates!) expect(open(o.x, o.z)).toBe(true);
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const lost = [...UNDERCITY.weapons, ...UNDERCITY.throwables, ...UNDERCITY.items, ...UNDERCITY.zombies, ...UNDERCITY.spawns].flatMap((t) => {
      const room = 'zombie' in t ? ZOMBIES[t.zombie as ZombieId].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room);
      return walk(t.x, t.z) === Infinity || near.length ? [`${JSON.stringify(t)} near ${near.map((c) => `${c.x},${c.z}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('puts no prop in the earth, and those on a wall right on its face', () => {
    const wall = ['sewerladder', 'sewerpipe', 'sewerlamp'], bad = UNDERCITY.props.filter((o) => {
      if (o.prop === 'powerunit' && Math.hypot(o.x - UNDERCITY.den!.x, o.z - UNDERCITY.den!.z) < DEN.radius) return false; // Of the round chamber, see ratden.test.ts.
      const [dx, dz] = o.rot === 90 ? [1, 0] : [0, 1];
      if (wall.includes(o.prop)) return !open(o.x + dx * 0.5, o.z + dz * 0.5) || open(o.x - dx * 0.5, o.z - dz * 0.5);
      const [a, b] = PROPS[o.prop].size, turn = ((o.rot ?? 0) * Math.PI) / 180, hx = (Math.abs(Math.cos(turn)) * a + Math.abs(Math.sin(turn)) * b) / 2, hz = (Math.abs(Math.sin(turn)) * a + Math.abs(Math.cos(turn)) * b) / 2;
      return [-1, 1].some((i) => [-1, 1].some((j) => !open(o.x + i * (hx - 0.12), o.z + j * (hz - 0.12))));
    }).map((o) => `${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('keeps solid things apart, and barrels off the start, the pickups and the zombies', () => {
    const things = UNDERCITY.props.filter((o) => (PROPS[o.prop] as PropDef).solid !== false), bad: string[] = [], near = (list: readonly { x: number; z: number }[], o: { x: number; z: number }, gap: number) => list.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < gap);
    things.forEach((a, i) => things.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.z - b.z) < 1) bad.push(`${a.prop} and ${b.prop} at ${a.x}, ${a.z}`); }));
    for (const o of things.filter((o) => explosive(o.prop))) if (near([...UNDERCITY.items, ...UNDERCITY.weapons, ...UNDERCITY.throwables], o, 0.4 + PLAYER.radius + 0.3) || near(UNDERCITY.zombies, o, 0.9) || near([start], o, 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('has only who belongs down here', () => {
    const kinds = new Set(UNDERCITY.zombies.map((z) => z.zombie));
    for (const kind of ['walker', 'runner', 'ghoul', 'glutton', 'rat', 'gator'] as const) expect(kinds.has(kind), kind).toBe(true);
    for (const kind of ['brute', 'matron', 'bloater', 'deer', 'dog'] as const) { expect(kinds.has(kind)).toBe(false); expect(UNDERCITY.without).toContain(kind); }
    expect(UNDERCITY.props.some((o) => ['fueldrum', 'firebarrel'].includes(o.prop))).toBe(false);
  });

  it('lets the player pass every glutton of the main tunnel out of his reach', () => {
    const sits = UNDERCITY.zombies.filter((z) => z.zombie === 'glutton'), def: ZombieDef = ZOMBIES.glutton;
    const reach = sits.map((z) => ({ kind: 'circle' as const, x: z.x, z: z.z, r: def.reach + def.radius, low: true, surface: 'flesh' as const }));
    expect(sits.length).toBeGreaterThan(3);
    expect(new NavGrid(UNDERCITY.bounds, [...solid, ...reach]).distancesTo(ROUTE.at(-1)![0], ROUTE.at(-1)![1])(start.x, start.z)).toBeLessThan(Infinity);
  });

  it('ends in the round chamber, where the gate shuts behind the player', () => {
    const v = new World(EMPTY), den = UNDERCITY.den!;
    v.player.x = den.x - 24; v.player.z = den.z;
    for (let i = 0; i < 400 && !v.ratking; i++) v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60);
    expect(v.ratking).toBeTruthy();
    expect(v.beaten).toBe(false);
  });

  it.each(['walker', 'ghoul', 'rat', 'gator', 'roaches'] as const)('lets a %s get from every spawn to the nearest corner', (kind) => {
    const stuck: string[] = [], far = (v: World, z: Zombie) => { const d = v.nav.distanceAt(z.x, z.z); return d > 10 && d < 110; };
    for (const corner of ROUTE.slice(1, -1).flatMap((c, i) => [[(c[0] + ROUTE[i][0]) / 2, (c[1] + ROUTE[i][1]) / 2], c])) {
      const v = new World({ ...EMPTY, props: UNDERCITY.props.filter((o) => o.prop !== 'roachnest'), start: { x: corner[0], z: corner[1], facing: 0 } }), from = v.nav.distancesTo(corner[0], corner[1]);
      for (const s of UNDERCITY.spawns) if (Math.hypot(s.x - corner[0], s.z - corner[1]) < 34 && from(s.x, s.z) < 85) v.addZombie(kind, s.x, s.z);
      v.step(NO_INPUT, 1 / 30);
      for (let t = 0; t < 80 && v.zombies.some((z) => far(v, z)); t += 1 / 30) { v.player.health = 100; v.step(NO_INPUT, 1 / 30); }
      for (const z of v.zombies) if (far(v, z)) stuck.push(`${kind} at ${z.x.toFixed(1)}, ${z.z.toFixed(1)} on the way to ${corner}`);
    }
    expect(stuck).toEqual([]);
  }, 120_000);
});

describe('what lives down there', () => {
  /** An empty tunnel with the player at its start. */
  const alone = (zombies: typeof UNDERCITY.zombies = [], props: typeof UNDERCITY.props = []) => new World({ ...EMPTY, zombies, props, weapons: [], throwables: [], items: [] });
  const run = (v: World, seconds: number, each: (v: World) => void = () => {}) => { const seen = []; for (let t = 0; t < seconds; t += 1 / 60) { v.step(NO_INPUT, 1 / 60); seen.push(...v.drainEvents()); each(v); } return seen; };

  it('sends cockroaches out of a nest at intervals, and only so many', () => {
    const v = alone([], [{ prop: 'roachnest', x: 10, z: -4, rot: 0 }]), { nests } = PROPS.roachnest, came: number[] = [];
    for (let t = 0; t < 30; t += 1 / 60) { v.player.health = 100; v.step(NO_INPUT, 1 / 60); for (const e of v.drainEvents()) if (e.type === 'nestSpawns') came.push(t); }
    expect(came.length).toBe(nests.most);
    expect(came[1] - came[0]).toBeCloseTo(nests.every, 1);
    v.zombies = [];
    expect(run(v, 1).some((e) => e.type === 'nestSpawns')).toBe(true);
  });

  it('keeps a nest quiet while the player is far away', () => {
    const v = alone([], [{ prop: 'roachnest', x: 30, z: -4, rot: 0 }]);
    expect(run(v, 10).some((e) => e.type === 'nestSpawns')).toBe(false);
  });

  it('tears a nest down with a pistol, after which nobody comes and the way is free', () => {
    const v = alone([], [{ prop: 'roachnest', x: 9, z: 0.5, rot: 0 }]);
    let gone = false, shots = 0;
    for (let i = 0; i < 60 * 25 && !gone; i++) {
      v.player.health = 100;
      v.step({ ...NO_INPUT, aimX: 1, fire: i % 14 < 7 }, 1 / 60);
      for (const e of v.drainEvents()) { if (e.type === 'shot') shots++; if (e.type === 'nestDestroyed') gone = true; }
    }
    expect(gone).toBe(true);
    expect(shots).toBeGreaterThan(5);
    expect(v.objects).toEqual([]);
    expect(v.colliders.some((c) => c.x === 9 && c.z === 0.5)).toBe(false);
    expect(v.nav.isOpen(9.5, 0.5)).toBe(true);
    v.zombies = [];
    expect(run(v, 8).some((e) => e.type === 'nestSpawns')).toBe(false);
  });

  it('lets a swarm bite whoever stands in it, but not whoever rolls', () => {
    const v = alone(), z = v.addZombie('roaches', 0.2, 0.5);
    const bites = run(v, 2).filter((e) => e.type === 'playerHurt');
    expect(bites.length).toBeGreaterThanOrEqual(4);
    expect(bites.length).toBeLessThanOrEqual(6);
    expect(bites.every((e) => e.type === 'playerHurt' && e.slow === 'bites')).toBe(true);
    expect(z.state).toBe('chase');
  });

  it('splits the belly of a glutton as the player comes close, and lashes where they stood', () => {
    const v = alone([{ zombie: 'glutton', x: 12, z: 0.5, facing: -90 }]), z = v.zombies[0], p = v.player;
    expect(run(v, 2).some((e) => e.type === 'gutOpens')).toBe(false);
    p.x = 7;
    expect(run(v, 0.5).some((e) => e.type === 'gutOpens')).toBe(true);
    expect(z.gut!.open).toBe(false);
    const hit = run(v, 3);
    expect(z.gut!.open).toBe(true);
    expect(hit.some((e) => e.type === 'gutLash')).toBe(true);
    expect(p.health).toBeLessThan(100);
    // Stepping aside as they draw back is enough.
    p.health = 100;
    let from = p.z;
    for (let i = 0; i < 60 * 8; i++) {
      const drawn = z.state === 'windup', away = drawn && Math.abs(p.z - z.gut!.z) < 1.8;
      if (!drawn) from = p.z;
      v.step({ ...NO_INPUT, moveZ: away ? (from > 0 ? -1 : 1) : 0 }, 1 / 60);
    }
    expect(p.health).toBe(100);
    expect([z.x, z.z]).toEqual([12, 0.5]);
  });

  it('never lets anybody through a glutton, nor moves him', () => {
    const v = alone([{ zombie: 'glutton', x: 6, z: 0.5, facing: -90 }]);
    for (let i = 0; i < 120; i++) { v.player.health = 100; v.step({ ...NO_INPUT, moveX: 1 }, 1 / 60); expect(Math.hypot(v.player.x - 6, v.player.z - 0.5)).toBeGreaterThan(ZOMBIES.glutton.radius + PLAYER.radius - 0.1); }
    expect(v.zombies[0].x).toBe(6);
  });

  it('starts alligators on land, where they walk', () => {
    const v = new World(UNDERCITY), all = UNDERCITY.zombies.filter((z) => z.zombie === 'gator');
    expect(all.length).toBeGreaterThan(5);
    const z = v.addZombie('gator', 10, 0.5, 'idle');
    expect(z.under).toBe(false);
    run(v, 1.5);
    expect(z.x).toBeLessThan(9);
    expect(v.zombies.every((o) => !o.under)).toBe(true);
  });

  it('counts a ghoul as a brute for the card against brutes', () => {
    expect((ZOMBIES.ghoul as ZombieDef).like).toBe('brute');
  });
});
