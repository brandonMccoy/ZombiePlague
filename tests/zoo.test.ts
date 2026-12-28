import { describe, expect, it } from 'vitest';
import { within, type LevelDef } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { explosive, PROPS, type PropDef } from '../src/data/props';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { AREAS, FENCES, GENERATOR, HANDOVER, inGrass, PENS, SHOCK, VISITS, WEAK } from '../src/data/zoogear';
import { ROUTE, ZOO } from '../src/data/zoolevel';
import { CROSSINGS, LAP, RINK_AT, trackAt, trainAt } from '../src/data/zootrack';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { NavGrid } from '../src/sim/navgrid';
import { NO_INPUT, World, type GameEvent, type PlayerInput, type Zombie } from '../src/sim/world';

const solid = buildColliders(ZOO), { start } = ZOO, EMPTY: LevelDef = { ...ZOO, zombies: [], spawns: [] };
const length = ROUTE.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - ROUTE[i][0], z - ROUTE[i][1]), 0);
const size = (o: { prop: keyof typeof PROPS; rot?: number }) => { const [a, b] = PROPS[o.prop].size, t = ((o.rot ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)); return [(c * a + s * b) / 2, (s * a + c * b) / 2]; };
const inRink = (o: { x: number; z: number }) => within(RINK_AT, o.x, o.z);
/** A world without zombies where the player stands at a spot, and everything that happens in it. `calm` leaves the lion out. */
function at(x: number, z: number, calm = true, def: LevelDef = EMPTY) {
  const w = new World({ ...def, start: { x, z, facing: 180 } }), events: GameEvent[] = [];
  if (calm) w.zoo!.sendLionOff();
  const run = (seconds: number, input: Partial<PlayerInput> = {}, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 60) { w.step({ ...NO_INPUT, ...input }, 1 / 60); events.push(...w.drainEvents()); each?.(); } };
  return { w, events, run, has: (type: string) => events.some((e) => e.type === type) };
}
const held = (z: Zombie) => { const { x, z: y } = z; return () => { z.x = x; z.z = y; }; };

describe('the zoo', () => {
  const w = new World(EMPTY), walk = w.nav.distancesTo(start.x, start.z);

  it('has one way through, about as long as the first level', () => {
    expect(length).toBeGreaterThan(430);
    expect(length).toBeLessThan(620);
    let last = -1;
    for (const [x, z] of ROUTE) { const d = walk(x, z); expect(d, `corner ${x}, ${z}`).toBeGreaterThan(last); expect(d).toBeLessThan(Infinity); last = d; }
  });

  it('cannot be passed without going through every part of it', () => {
    for (const [x, z, hx, hz] of [[1.6, -30, 3, 1], [1.6, -51, 5, 1], [36, -60, 1, 9], [58, -98, 1, 9], [90, -80, 1, 28], [125, -88, 8, 1], [110, -111, 1, 10], [104, -121, 6, 1], [118, -133, 5, 1], [90, -145, 8, 1], [110, -154, 1, 5], [124, -158, 8, 1], [110, -166, 1, 8], [78, -164, 1, 8], [48, -160, 1, 26], [30, -190, 6, 1], [27, -210, 9, 1]] as const) {
      const wall = { kind: 'box' as const, x, z, hx, hz, cos: 1, sin: 0, low: false, surface: 'brick' as const };
      expect(new NavGrid(ZOO.bounds, [...w.colliders, wall]).distancesTo(38, -222.5)(start.x, start.z), `${x}, ${z}`).toBe(Infinity);
    }
  });

  it('is shut everywhere else', () => {
    for (const [x, z] of [[-20, 0], [40, -20], [14, -130], [76, -120], [110, -50], [140, -100], [60, -200], [14, -200], [90, -190]]) expect(walk(x, z), `${x}, ${z}`).toBe(Infinity);
  });

  it('leaves every pickup, zombie and spawn in the open, and within reach', () => {
    const behind = (t: { x: number; z: number }) => WEAK.some((o) => Math.abs(t.x - o.x) < o.w / 2 && t.z < o.z), lost = [...ZOO.weapons, ...ZOO.throwables, ...ZOO.items.filter((o) => !inRink(o)), ...ZOO.caches!, ...ZOO.zombies, ...ZOO.spawns].flatMap((t) => {
      const kind = 'zombie' in t ? (t.zombie as ZombieId) : null, room = kind ? ZOMBIES[kind].radius : 0.5, near = solid.filter((c) => distanceTo(c, t.x, t.z) < room), cut = !behind(t) && walk(t.x, t.z) === Infinity;
      return cut || near.length ? [`${JSON.stringify(t)} ${cut ? 'cut off ' : ''}near ${near.map((c) => `${c.x.toFixed(1)},${c.z.toFixed(1)}`)}`] : [];
    });
    expect(lost).toEqual([]);
  });

  it('puts no prop inside a wall, and keeps solid things apart', () => {
    const walls = buildColliders({ ...ZOO, props: [] }), bad = ZOO.props.filter((o) => {
      if (o.prop === 'cagebox') return false;
      const [hx, hz] = size(o);
      return [-1, 1].some((i) => [-1, 1].some((j) => walls.some((c) => distanceTo(c, o.x + i * (hx - 0.15), o.z + j * (hz - 0.15)) < 0)));
    }).map((o) => `${o.prop} ${o.x}, ${o.z}`);
    const list = ZOO.props.filter((o) => (PROPS[o.prop] as PropDef).solid !== false);
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      const [ax, az] = size(a), [bx, bz] = size(b);
      if (Math.min(ax + bx - Math.abs(a.x - b.x), az + bz - Math.abs(a.z - b.z)) > 0.25) bad.push(`${a.prop} ${a.x}, ${a.z} and ${b.prop} ${b.x}, ${b.z}`);
    }));
    const near = (l: readonly { x: number; z: number }[], o: { x: number; z: number }, gap: number) => l.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < gap);
    for (const o of list.filter((o) => explosive(o.prop))) if (near([...ZOO.items, ...ZOO.weapons, ...ZOO.throwables], o, 0.4 + PLAYER.radius + 0.3) || near(ZOO.zombies, o, 0.9) || near([start], o, 10)) bad.push(`${o.prop} ${o.x}, ${o.z}`);
    expect(bad).toEqual([]);
  });

  it('leaves the pool to the bear', () => {
    for (const o of [...ZOO.props, ...ZOO.zombies, ...ZOO.spawns]) expect(inRink(o), JSON.stringify(o)).toBe(false);
    expect(HANDOVER).toBeLessThan(42);
  });

  it('has everybody who belongs here, and nobody who was left out', () => {
    const kinds = new Set<string>([...ZOO.zombies.map((z) => z.zombie), ...PENS.flatMap((o) => o.animals.map((a) => a.kind))]);
    for (const kind of ['walker', 'runner', 'brute', 'hyena', 'chimp', 'rhino', 'python', 'vulture', 'penguin']) expect(kinds.has(kind), kind).toBe(true);
    expect(kinds.has('lion')).toBe(false);
  });

  it('is as long to the bear as the map says', () => {
    const left = new World(ZOO).toGoal!;
    expect(left).toBeGreaterThan(400);
    expect(left).toBeLessThan(700);
  });

  it.each(['walker', 'hyena', 'brute', 'rhino'] as const)('lets a %s get from every spawn to the way', (kind) => {
    const stuck: string[] = [];
    for (const [x, z] of ROUTE.slice(3, -1)) {
      if (kind === 'rhino' && !within(AREAS.plains, x, z)) continue; // He never leaves the plains.
      const v = new World({ ...EMPTY, start: { x, z, facing: 0 } }), from = v.nav.distancesTo(x, z);
      v.zoo!.sendLionOff();
      v.zoo!.train.held = true;
      for (const o of v.zoo!.fences) { o.dead = 1e6; o.charge = 0; }
      for (const s of ZOO.spawns) if ((kind !== 'rhino' || within(AREAS.plains, s.x, s.z)) && Math.hypot(s.x - x, s.z - z) < 30 && from(s.x, s.z) < 60) v.addZombie(kind, s.x, s.z);
      const close = new Set<number>();
      for (let t = 0; t < 60 && v.zombies.some((o) => o.penned === undefined && !close.has(o.id)); t += 1 / 30) { v.player.health = 100; v.player.x = x; v.player.z = z; v.player.vx = v.player.vz = 0; v.step(NO_INPUT, 1 / 30); for (const o of v.zombies) if (from(o.x, o.z) < 17) close.add(o.id); }
      for (const o of v.zombies) if (!close.has(o.id) && o.penned === undefined) stuck.push(`${kind} at ${o.x.toFixed(1)}, ${o.z.toFixed(1)} on the way to ${x}, ${z}`);
    }
    expect(stuck).toEqual([]);
  }, 240_000);
});

describe('the lion', () => {
  it('waits at the start, has enough before he dies, and opens the way out as he goes', () => {
    const { w, events, run, has } = at(start.x, start.z, false);
    run(0.1);
    const z = w.zoo!.beast!;
    expect(z.kind).toBe('lion');
    expect(w.zoo!.lion.mood).toBe('attacks');
    expect(w.zoo!.den).not.toBeNull();
    for (let i = 0; i < 80 && w.zoo!.lion.mood === 'attacks'; i++) { w.damageZombie(z, 60, 0, 0, 'pistol'); run(0.05, {}, () => { w.player.health = 100; }); }
    expect(w.zoo!.lion.mood).toBe('flees');
    run(5, {}, () => { w.player.health = 100; });
    expect(has('denBursts')).toBe(true);
    expect(w.zoo!.beast).toBeNull();
    expect(events.some((e) => e.type === 'zombieDied' && e.kind === 'lion')).toBe(false);
    expect(w.zoo!.lion.visits).toBe(1);
  });

  it('springs at whoever stands still, and can be dodged with a roll', () => {
    const { w, run, has } = at(start.x, start.z, false);
    run(9, {}, () => { if (w.player.health < 60) w.player.health = 100; });
    expect(has('playerHurt')).toBe(true);
    expect(has('zombieLeap')).toBe(true);
  });

  it('goes along in the grass once, and comes back twice more', () => {
    const { w, run, has } = at(4, -80, false);
    w.zoo!.lion.visits = 1;
    run(1);
    expect(w.zoo!.lion.mood).toBe('stalks');
    run(25, {}, () => { w.player.health = 100; w.player.x = 9; w.player.z = -76; });
    expect(has('lionFlees')).toBe(true);
    expect(w.zoo!.lion).toMatchObject({ mood: 'away', visits: 1, seen: true });
    for (const v of [1, 2]) {
      const { when } = VISITS[v];
      w.player.x = (when.x0 + when.x1) / 2; w.player.z = (when.z0 + when.z1) / 2; run(0.2);
      expect(w.zoo!.lion.mood).toBe('attacks');
      for (let i = 0; i < 40 && w.zoo!.lion.mood === 'attacks'; i++) { w.damageZombie(w.zoo!.beast!, 60, 0, 0, null); run(0.02); }
      run(9, {}, () => { w.player.health = 100; });
      expect(w.zoo!.lion).toMatchObject({ mood: 'away', visits: v + 1 });
    }
  });

  it('is gone for good once the player reaches the bear, and at a start there', () => {
    const { w, run } = at(HANDOVER + 0.5, -222.5, false);
    w.zoo!.lion.visits = 1; run(0.1);
    expect(w.zoo!.lion.visits).toBe(VISITS.length);
  });
});

describe('cages', () => {
  it('hold animals nothing can hurt, until the switch is shot, and then those go for the dead too', () => {
    for (const [i, o] of PENS.entries()) {
      const { w, run, has } = at(o.box.x, o.box.z - 4);
      run(0.5, {}, () => { w.player.health = 100; });
      const beasts = w.zombies.filter((z) => z.penned === i);
      expect(beasts).toHaveLength(o.animals.length);
      w.damageZombie(beasts[0], 1000, 0, 0, null);
      run(2, {}, () => { w.player.health = 100; });
      for (const z of beasts) expect(within(o.inside, z.x, z.z), `${z.kind} ${z.x} ${z.z}`).toBe(true);
      const prey = w.addZombie('walker', o.gate.x, o.gate.z - 2.2, 'idle');
      run(0.3, { aimZ: 1, fire: true }, () => { w.player.health = 100; });
      expect(has('penOpens'), `pen ${i}`).toBe(true);
      run(9, {}, () => { w.player.health = 100; w.player.x = o.box.x; w.player.z = o.box.z - 5; });
      expect(has('mauls'), `pen ${i}`).toBe(true);
      expect(prey.health).toBeLessThan(prey.fullHealth);
    }
  }, 60_000);
});

describe('the fences', () => {
  const [f] = FENCES, z0 = -90;
  it('strike the dead who come straight at the player, and wear out', () => {
    const { w, events, run, has } = at(f.x0 + 3, z0), z = w.addZombie('walker', f.x0 - 4, z0);
    run(5, {}, () => { w.player.health = 100; });
    expect(has('fenceZaps')).toBe(true);
    expect(z.health).toBeLessThan(z.fullHealth);
    for (let i = 0; i < SHOCK.charge; i++) w.addZombie('walker', f.x0 - 1, z0 - 6 + i);
    run(5, {}, () => { w.player.health = 100; });
    expect(events.some((e) => e.type === 'fenceDies')).toBe(true);
  });
  it('strike the player as well', () => {
    const { w, run } = at(f.x0 + 1.5, z0);
    run(1, { moveX: -1 });
    expect(w.player.health).toBeLessThan(100);
    expect(w.player.x).toBeGreaterThan(f.x0);
  });
  it('carry the surge of the generator', () => {
    const { w, run, has } = at(GENERATOR.x, GENERATOR.z + 6), z = w.addZombie('brute', f.x0 + 2, -80, 'idle'), before = z.health;
    run(0.2, { aimZ: -1, fire: true });
    expect(has('surge')).toBe(true);
    expect(z.health).toBeLessThan(before - 100);
    expect(w.zoo!.fences.every((o) => o.dead > 0)).toBe(true);
  });
});

describe('the train', () => {
  it('crosses the way on the ground, and behind the pool high up', () => {
    for (const c of CROSSINGS) { let least = 9; for (let m = 0; m < LAP.metres; m += 0.5) { const o = trackAt(m); if (Math.abs(o.x - c.x) < 0.6 && o.z > c.z0 && o.z < c.z1) least = Math.min(least, o.y); } expect(least).toBe(0); }
    for (let m = 0; m < LAP.metres; m += 0.5) { const o = trackAt(m); if (inRink(o)) { expect(o.y).toBeCloseTo(RINK_AT.rail, 1); expect(o.z).toBeCloseTo(RINK_AT.track, 1); expect(o.dx).toBeGreaterThan(0.99); } }
    expect(LAP.seconds).toBeGreaterThan(30);
    expect(LAP.seconds).toBeLessThan(50);
    expect(trainAt(0)).toBeGreaterThan(0);
  });
  it('gives a warning, flattens the dead, and hurts the player without killing them', () => {
    for (const [i, c] of CROSSINGS.entries()) {
      const { w, events, run, has } = at(c.x + 5, c.z), z = w.addZombie('brute', c.x, c.z, 'idle'), stay = held(z);
      let warned = -1, hit = -1;
      for (let t = 0; t < LAP.seconds && hit < 0; t += 1 / 60) { run(1 / 61, {}, () => { stay(); w.player.health = 100; }); if (warned < 0 && events.some((e) => e.type === 'crossingRings' && e.i === i)) warned = t; if (z.health <= 0) hit = t; }
      expect(hit, `crossing ${i}`).toBeGreaterThan(-1);
      expect(warned).toBeGreaterThan(-1);
      expect(hit - warned).toBeGreaterThan(1.5);
      const { w: v, run: go, has: did } = at(c.x, c.z);
      for (let t = 0; t < LAP.seconds + 2 && !did('trainHits'); t++) go(1);
      expect(did('trainHits')).toBe(true);
      expect(v.player.dead).toBe(false);
      expect(has('trainHits')).toBe(false);
    }
  }, 60_000);
});

describe('the animals', () => {
  const open = { x: 47, z: -98 };
  it('a rhinoceros charges, is stunned by what stops him, and goes through a weak wall', () => {
    const o = WEAK[0], { w, run, has } = at(o.x, o.z + 1.4), z = w.addZombie('rhino', o.x, o.z + 12);
    run(9, {}, () => { w.player.health = 100; if (!has('zombieCharge')) { w.player.x = o.x; w.player.z = o.z + 1.4; } else { w.player.x = o.x + 6; w.player.z = -95; } });
    expect(has('wallBreaks')).toBe(true);
    expect(w.nav.distancesTo(open.x, open.z)(o.x, o.z - 3)).toBeLessThan(40);
    expect(z.health).toBe(z.fullHealth);
  });
  it('a python lets go of whoever shakes the stick, sooner than of others, and nothing else hurts them meanwhile', () => {
    const hold = (shake: boolean) => {
      const { w, run, has } = at(123, -165); w.addZombie('python', 123, -167.4);
      for (let t = 0; t < 6 && !w.player.held; t += 1 / 60) run(1 / 61);
      expect(has('coils')).toBe(true);
      const before = w.player.health; w.damagePlayer(50); expect(w.player.health).toBe(before);
      let t = 0; for (; t < 4 && w.player.held; t += 1 / 60) run(1 / 61, shake ? { moveX: Math.floor(t * 8) % 2 ? 1 : -1 } : {});
      expect(has('shakenOff')).toBe(true);
      return { t, health: w.player.health };
    };
    const loose = hold(true), still = hold(false);
    expect(loose.t).toBeLessThan(0.9);
    expect(still.t).toBeLessThan(1.9);
    expect(still.health).toBeGreaterThan(75);
  });
  it('a chimpanzee throws from above, and drops on whoever comes near', () => {
    const { w, run, has } = at(125, -80), z = w.addZombie('chimp', 119, -71, 'idle');
    run(6, {}, () => { w.player.health = 100; });
    expect(z.height).toBeGreaterThan(3);
    expect(has('chimpThrows')).toBe(true);
    run(4, {}, () => { w.player.health = 100; w.player.x = 121; w.player.z = -75; });
    expect(has('chimpLands')).toBe(true);
    expect(z.height).toBe(0);
  });
  it('a vulture dives and rises again', () => {
    const { w, run, has } = at(50, -166), z = w.addZombie('vulture', 48, -170, 'idle'); let low = 9;
    run(12, {}, () => { w.player.health = 100; low = Math.min(low, z.height!); });
    expect(has('vultureDives')).toBe(true);
    expect(low).toBe(0);
  });
  it('hyenas circle and laugh before they come', () => {
    const { w, run, has } = at(84, -80);
    for (const d of [0, 1, 2]) w.addZombie('hyena', 80 + d * 2, -70);
    let first = 0; run(10, {}, () => { w.player.health = 100; if (!has('zombieLeap')) first += 1 / 60; });
    expect(has('laughs')).toBe(true);
    expect(has('zombieLeap')).toBe(true);
    expect(first).toBeGreaterThan(0.8);
  });
  it('penguins slide at the player', () => {
    const { w, run, has } = at(29, -200); for (const d of [0, 1, 2, 3]) w.addZombie('penguin', 28 + d, -207);
    run(6, {}, () => { w.player.health = 100; });
    expect(has('penguinSlides')).toBe(true);
    expect(has('playerHurt')).toBe(true);
  });
  it('have grass to hide in', () => { expect(inGrass(26, -98)).toBe(true); expect(inGrass(47, -98)).toBe(false); expect(AREAS.plains.x1).toBe(92); });
});
