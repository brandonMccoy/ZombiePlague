import { describe, expect, it } from 'vitest';
import { BOARDINGS, CLIMBERS, COURSE, LOADS, ORCA, SAILING, SHIP, SHUT, SLICKS, WINCH } from '../src/data/docksgear';
import { DOCKS, ROUTE } from '../src/data/dockslevel';
import { within } from '../src/data/level';
import { PROPS, type PropDef } from '../src/data/props';
import { PIER } from '../src/data/pier';
import { WEAPONS } from '../src/data/weapons';
import { distanceTo } from '../src/sim/collision';
import { NO_INPUT, World, type GameEvent } from '../src/sim/world';

const DT = 1 / 30;
const bare = { ...DOCKS, zombies: [], spawns: [] };
/** The player walks to a spot by the ways zombies use. */
function walk(w: World, x: number, z: number, near = 0.7, most = 60): boolean {
  const far = w.nav.distancesTo(x, z);
  w.nav.setTarget(w.player.x, w.player.z);
  for (let t = 0; t < most; t += DT) {
    const p = w.player, d = Math.hypot(p.x - x, p.z - z);
    if (d < near) return true;
    let best = { x, z }, least = Infinity;
    if (d > 1.5) for (let a = 0; a < 16; a++) { const q = { x: p.x + Math.cos((a / 8) * Math.PI) * 1.05, z: p.z + Math.sin((a / 8) * Math.PI) * 1.05 }, v = far(q.x, q.z); if (v < least && w.nav.clearPath(p.x, p.z, q.x, q.z)) { least = v; best = q; } }
    const dx = best.x - p.x, dz = best.z - p.z, l = Math.hypot(dx, dz) || 1;
    w.step({ ...NO_INPUT, moveX: dx / l, moveZ: dz / l }, DT); w.events.length = 0;
    p.health = 100;
  }
  return false;
}
const aboard = (w: World) => { w.player.x = COURSE.moored + 5; w.player.z = COURSE.z; };
/** Steps until something is so, and returns what happened on the way. */
function until(w: World, done: () => boolean, most: number, each?: () => void): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < most && !done(); t += DT) { each?.(); w.step(NO_INPUT, DT); all.push(...w.events); w.events.length = 0; }
  expect(done()).toBe(true);
  return all;
}

describe('the docks', () => {
  // What lies on the far side, past 130 m, belongs to tests/captain.test.ts.
  it('nothing lies in a wall or in the river, and all of it can be walked to', () => {
    const w = new World(bare), lies = w.nav.distancesTo(COURSE.moored + 5, COURSE.z), wrong: string[] = [];
    // Before the first load is down the market is behind a gate.
    w.nav.open(w.docks!.gate!, w.colliders.filter((c) => c !== w.docks!.gate));
    const way = w.nav.distancesTo(COURSE.moored + 5, COURSE.z);
    expect(lies(-2, -30)).toBe(Infinity);
    for (const [what, list] of Object.entries({ weapons: DOCKS.weapons, items: DOCKS.items, throwables: DOCKS.throwables, zombies: DOCKS.zombies, spawns: DOCKS.spawns, caches: DOCKS.caches!, climbers: CLIMBERS })) for (const o of list) if (o.x < 130 && way(o.x, o.z) === Infinity) wrong.push(`${what} ${o.x} ${o.z}`);
    expect(wrong).toEqual([]);
    expect(way(DOCKS.start.x, DOCKS.start.z)).toBeGreaterThan(150);
  });
  it('no two solid things stand in each other', () => {
    const w = new World(bare), wrong: string[] = [];
    for (const o of SHUT) for (const p of DOCKS.props) { const def: PropDef = PROPS[p.prop]; const c = w.docks!.shut.find((s) => s.x === o.x && s.z === o.z)!.shape; if (def.solid !== false && distanceTo(c, p.x, p.z) < Math.min(...def.size) / 2 - 0.05) wrong.push(`${p.prop} ${p.x} ${p.z}`); }
    for (const s of SLICKS) expect(DOCKS.lots.some((l) => within(l, s.x0, s.z0))).toBe(true);
    expect(wrong).toEqual([]);
  });
  it('can be walked from the bank to the boat, past the gate a load breaks', () => {
    const w = new World(bare, 3), gate = LOADS.find((o) => o.opens)!;
    for (const [x, z] of ROUTE.slice(1)) {
      if (z < -47 && w.docks!.gate) {
        expect(walk(w, -2, -52, 0.7, 6)).toBe(false);
        w.docks!.shoot(gate.box.x, gate.box.z - 3, 0, 1, 20);
        until(w, () => !w.docks!.gate, 2);
      }
      expect(walk(w, x, z), `to ${x} ${z}`).toBe(true);
    }
    expect(w.voyage!.on(w.player.x, w.player.z)).toBe(true);
  }, 60000);
  it('a load crushes the crowd under it, and hurts the player', () => {
    const w = new World(bare), o = LOADS[0];
    w.addZombie('walker', o.x, o.z); w.addZombie('brute', o.x + 2, o.z); const far = w.addZombie('walker', o.x, o.z + 5);
    w.docks!.shoot(o.box.x, o.box.z + 4, 0, -1, 20);
    until(w, () => w.docks!.loads[0].state === 'lies', 2);
    expect(w.zombies).toEqual([far]);
  });
  it('those in a container burst out of it', () => {
    const w = new World(bare), o = SHUT[0];
    w.player.x = o.x - 6; w.player.z = o.z;
    const seen = until(w, () => w.docks!.shut[0].state === 'open', 3);
    expect(seen.filter((e) => e.type === 'bangs').length).toBeGreaterThan(2);
    expect(w.zombies.length).toBe(o.inside.length);
  });
  it('the chainsaw cuts all in front, but nobody behind', () => {
    const w = new World({ ...bare, props: [] });
    w.player.x = -9; w.player.z = -16; w.player.heading = 0;
    w.giveWeapon('chainsaw');
    const a = w.addZombie('walker', -9.5, -14.4), b = w.addZombie('walker', -8.3, -14.5), c = w.addZombie('walker', -9, -18), d = w.addZombie('walker', -9, -12);
    for (let t = 0; t < 0.3; t += DT) w.step({ ...NO_INPUT, aimZ: 1, fire: true }, DT);
    expect(a.health).toBeLessThan(a.fullHealth - 3 * WEAPONS.chainsaw.damage); expect(b.health).toBeLessThan(b.fullHealth);
    expect(c.health).toBe(c.fullHealth); expect(d.health).toBe(d.fullHealth);
  });
});

describe('the boat', () => {
  it('casts off with the player, fights, and is handed over at the far side', () => {
    const w = new World(bare, 5), v = w.voyage!;
    aboard(w);
    until(w, () => v.phase === 'castoff', 4);
    const at = w.player.x - v.x;
    until(w, () => v.phase === 'battle', 40, () => { w.player.health = 100; });
    expect(w.player.x - v.x).toBeCloseTo(at, 1); expect(v.x).toBeCloseTo(COURSE.holds, 3);
    const seen = until(w, () => v.phase === 'approach', 200, () => { w.player.health = 100; w.player.lastStandUsed = false; for (const z of [...w.zombies]) if (z.state !== 'climb') w.damageZombie(z, 9e3, 0, 0, null); });
    expect(seen.filter((e) => e.type === 'climbsOut').length).toBe(BOARDINGS.reduce((n, o) => n + o.count, 0));
    expect(seen.some((e) => e.type === 'orcaBeaches')).toBe(true); expect(seen.some((e) => e.type === 'orcaBumps')).toBe(true); expect(seen.some((e) => e.type === 'netReady')).toBe(true);
    const last = until(w, () => v.phase === 'landed', 40, () => { w.player.health = 100; });
    expect(last.filter((e) => e.type === 'landed').length).toBe(1);
    expect(w.zombies.filter((z) => z.kind !== 'captain')).toEqual([]); expect(Math.abs(v.x - COURSE.lands)).toBeLessThan(0.5); expect(v.on(w.player.x, w.player.z)).toBe(true); expect(v.speed).toBeGreaterThan(6);
  });
  it('nobody falls off it, and the way over the deck is found', () => {
    const w = new World(bare, 8), v = w.voyage!;
    aboard(w); until(w, () => v.phase === 'battle', 50);
    const z = w.addZombie('walker', v.x - 9.9, v.z);
    let least = Infinity;
    until(w, () => v.time > 60, 70, () => { w.player.health = 100; w.player.x = v.x + 6; w.player.z = v.z; least = Math.min(least, Math.hypot(z.x - w.player.x, z.z - w.player.z)); for (const o of w.zombies) if (o.state !== 'climb') expect(v.on(o.x, o.z, 0.7), `${o.kind} ${o.x - v.x} ${o.z - v.z}`).toBe(true); });
    expect(least).toBeLessThan(2.5);
  });
  it('tips toward the orca, which eats whoever stands at that edge', () => {
    const w = new World(bare, 2), v = w.voyage!;
    aboard(w); until(w, () => v.phase === 'battle', 50);
    let most = 0;
    until(w, () => v.orca!.act === 'lies', 60, () => { w.player.health = 100; w.player.x = v.x + 1; w.player.z = v.z; });
    const { side } = v.orca!, z = w.addZombie('walker', v.orca!.x - ORCA.side, v.z + side * 1.6);
    until(w, () => v.orca!.act === 'circles', 8, () => { w.player.x = v.x + 7; w.player.z = v.z; w.player.health = 100; most = Math.max(most, side * v.roll); });
    expect(most).toBeGreaterThan(0.12); expect(z.health).toBeLessThanOrEqual(0);
    until(w, () => Math.abs(v.roll) < 0.06, 5);
  });
  it('the net sweeps the deck once its lever is hit', () => {
    const w = new World(bare, 2), v = w.voyage!;
    aboard(w); until(w, () => v.phase === 'battle' && !!v.lever, 80, () => { w.player.health = 100; w.player.x = v.x + 5; w.player.z = v.z; });
    const z = w.addZombie('brute', v.x + 5, v.z + 1.5);
    w.player.x = v.x - 9.9; w.player.z = v.z + 2.4;
    const l = v.lever!; w.docks!.shoot(l.x + 3, l.z, -1, 0, 20);
    until(w, () => v.winch.swing === null, 3);
    expect(z.health).toBeLessThanOrEqual(0); expect(v.winch.rest).toBeCloseTo(WINCH.rest, 0); expect(v.lever).toBeNull();
  });
  it('leaves nothing unseen behind where it landed, so the arm of the crane can be walked ashore', () => {
    const w = new World(bare, 3, null, true), v = w.voyage!, p = w.player, step = (moveX = 0) => { w.step({ ...NO_INPUT, moveX }, 1 / 60); w.drainEvents(); };
    step();
    const c = w.captain!, tip = c.at(PIER.crane.falls);
    for (const o of v.crates) expect(w.colliders).not.toContain(o.shape);
    for (let i = 0; i < 60 * 20 && c.phase !== 'fight'; i++) step();
    for (let i = 0; i < 60 * 60 && c.alive; i++) { p.health = 100; p.invulnerable = Infinity; w.harmBoss(c.zombie, 900, {}); step(); }
    for (let i = 0; i < 60 * 20 && !c.crossable; i++) step();
    expect(c.crossable).toBe(true);
    p.x = tip.x + 1; p.z = tip.z;
    for (let i = 0; i < 60 * 40 && !w.beaten; i++) step(1);
    expect(w.beaten).toBe(true);
  });
  it('starts at the far side for whoever died to its boss', () => {
    const w = new World(DOCKS, 1, null, true);
    expect(w.voyage!.phase).toBe('landed'); expect(w.voyage!.x).toBe(COURSE.lands); expect(SAILING.last).toBeGreaterThan(0); expect(SHIP.along).toBe(22);
  });
});
