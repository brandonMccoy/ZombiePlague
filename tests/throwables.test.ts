import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef } from '../src/data/level';
import { THROW, THROWABLES, THROWABLE_ORDER, type ThrowableId } from '../src/data/throwables';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, resolveCircle } from '../src/sim/collision';
import { patchRadius, thrownAt, NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const STEP = 1 / 60;
const EMPTY: LevelDef = { ...LEVEL, start: { x: 0, z: 0, facing: 0 }, buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [] };

function field(kind: ThrowableId = 'frag', level: LevelDef = EMPTY): World {
  const w = new World(level, 5);
  Object.assign(w.player.throwables, { frag: 5, molotov: 5, ice: 5 });
  w.player.throwable = kind;
  return w;
}
function run(w: World, input: Partial<PlayerInput>, seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) { w.step({ ...NO_INPUT, ...input }, STEP); all.push(...w.events); w.events = []; }
  return all;
}
/** Aims at a spot, throws, lets go and waits until it has gone off. */
function toss(w: World, x: number, z: number): GameEvent[] {
  const throwAt = { x: x - w.player.x, z: z - w.player.z };
  return [...run(w, { aimThrow: true, throwAt }, 0.1), ...run(w, { aimThrow: true, throwAt, fire: true }, STEP), ...run(w, {}, 1)];
}
function stand(w: World, kind: ZombieId, x: number, z: number) {
  const z0 = w.addZombie(kind, x, z, 'idle');
  z0.health = 1e6;
  return z0;
}
const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;

describe('throwing', () => {
  it('puts the throwable away when the aim is let go, and throws nothing', () => {
    const w = field();
    const events = [...run(w, { aimThrow: true }, 0.5), ...run(w, {}, 1)];
    expect(count(events, 'thrown') + count(events, 'blast') + count(events, 'shot')).toBe(0);
    expect(w.player.aiming).toBeNull();
    expect(w.player.throwables.frag).toBe(5);
    expect(count(run(w, { fire: true }, STEP), 'shot')).toBe(1);
  });

  it('throws one for each pull of the trigger, and no gun fires until the trigger is let go', () => {
    const w = field();
    w.giveWeapon('smg');
    run(w, { aimThrow: true }, 0.1);
    const held = [...run(w, { aimThrow: true, fire: true }, 2), ...run(w, { fire: true }, 0.5)];
    expect(count(held, 'thrown')).toBe(1);
    expect(count(held, 'shot')).toBe(0);
    run(w, {}, STEP);
    expect(count(run(w, { fire: true }, 0.2), 'shot')).toBeGreaterThan(0);
  });

  it('does not throw with a trigger that was still held from shooting', () => {
    const w = field();
    w.giveWeapon('smg');
    run(w, { fire: true }, 0.3);
    expect(count(run(w, { fire: true, aimThrow: true }, 1), 'thrown')).toBe(0);
  });

  it('moves the marker with the right stick and leaves it when the stick is let go', () => {
    const w = field();
    run(w, { aimThrow: true }, 0.1);
    const before = { ...w.player.aiming! };
    run(w, { aimThrow: true, aimX: 1 }, 0.3);
    const after = { ...w.player.aiming! };
    expect(after.x - before.x).toBeCloseTo(0.3 * THROW.markerSpeed, 0);
    run(w, { aimThrow: true }, 0.5);
    expect(w.player.aiming).toEqual(after);
    run(w, { aimThrow: true, aimX: 1, aimZ: 1 }, 5);
    expect(Math.hypot(w.player.aiming!.x, w.player.aiming!.z)).toBeCloseTo(THROW.far, 3);
  });

  it('lands on the marker', () => {
    const w = field(), blast = toss(w, 6, 3).find((e) => e.type === 'blast');
    expect(blast).toMatchObject({ kind: 'frag', x: 6, z: 3 });
    const path = { x0: 1, z0: 2, x1: 6, z1: 3 };
    expect(thrownAt(path, 0)).toMatchObject({ x: 1, z: 2 });
    expect(thrownAt(path, 1)).toMatchObject({ x: 6, z: 3 });
  });

  it('stops short of a building, and flies over a car', () => {
    const wall = { ...EMPTY, buildings: [{ x0: -5, z0: 6, x1: 5, z1: 10, h: 3, color: 0 }] };
    expect((toss(field('frag', wall), 0, 10).find((e) => e.type === 'blast') as { z: number }).z).toBeLessThan(6);
    const car = { ...EMPTY, props: [{ prop: 'sedan' as const, x: 0, z: 4, yaw: 0 }] };
    expect((toss(field('frag', car), 0, 9).find((e) => e.type === 'blast') as { z: number }).z).toBeCloseTo(9);
  });

  it('swaps apart from the gun, past kinds that have run out', () => {
    const w = field(), gun = w.weapon.id, swap = () => { run(w, { cycleThrowable: true }, STEP); return w.player.throwable; };
    expect([swap(), swap(), swap()]).toEqual(['molotov', 'ice', 'frag']);
    w.player.throwables.molotov = 0;
    expect(swap()).toBe('ice');
    expect(w.weapon.id).toBe(gun);
  });

  it('moves on to the next kind it still has once the last one is thrown', () => {
    const w = field('frag');
    Object.assign(w.player.throwables, { frag: 2, molotov: 0, ice: 1 });
    toss(w, 0, 9);
    expect(w.player.throwable).toBe('frag');
    // Still aiming, so the next kind is ready at once, but the held trigger does not throw it.
    const events = [...run(w, { aimThrow: true }, 0.1), ...run(w, { aimThrow: true, fire: true }, 1.5)];
    expect(events.filter((e) => e.type === 'thrown')).toEqual([{ type: 'thrown', kind: 'frag' }]);
    expect(events.find((e) => e.type === 'blast')).toMatchObject({ kind: 'frag' });
    expect(w.player.throwable).toBe('ice');
    expect(w.player.aiming).not.toBeNull();
    run(w, {}, 0.1);
    expect(toss(w, 0, 9).find((e) => e.type === 'blast')).toMatchObject({ kind: 'ice' });
    // Nothing is left to change to.
    expect(w.player.throwable).toBe('ice');
  });

  it('cannot be aimed with none left', () => {
    const w = field();
    w.player.throwables.frag = 0;
    run(w, { aimThrow: true, fire: true }, 0.2);
    expect(w.player.aiming).toBeNull();
  });

  it('is found in the street, up to what one can carry', () => {
    const w = new World({ ...EMPTY, throwables: THROWABLE_ORDER.map((throwable) => ({ throwable, x: 0, z: 0 })) }, 1);
    run(w, {}, 0.1);
    for (const id of THROWABLE_ORDER) expect(w.player.throwables[id]).toBe(THROWABLES[id].perPickup);
    expect(LEVEL.throwables.map((t) => t.throwable).sort()).toEqual(expect.arrayContaining(['frag', 'ice', 'molotov']));
  });
});

describe('in the city', () => {
  it('every throwable lies in the open, not on a car', () => {
    const solid = buildColliders(LEVEL), clear = (x: number, z: number) => { const p = { x, z }; resolveCircle(solid, p, 0.8); return Math.hypot(p.x - x, p.z - z) < 1e-6; };
    const spots = Array.from({ length: 289 }, (_, i) => ({ x: ((i % 17) - 8) / 2, z: (Math.floor(i / 17) - 8) / 2 })).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    // Names the nearest free spot for each one that is stuck.
    const stuck = LEVEL.throwables.filter((t) => !clear(t.x, t.z)).map((t) => { const s = spots.find((o) => clear(t.x + o.x, t.z + o.z)); return `${t.throwable} ${t.x},${t.z} -> ${s && `${t.x + s.x},${t.z + s.z}`}`; });
    expect(stuck).toEqual([]);
  });
});

describe('what they do', () => {
  it('frag: only physical damage, less toward the edge', () => {
    const w = field('frag'), near = stand(w, 'walker', 0, 9), edge = stand(w, 'walker', 0, 9 + 4.4), off = stand(w, 'walker', 0, 20);
    toss(w, 0, 9);
    const lost = [near, edge, off].map((z) => 1e6 - z.health);
    expect(lost[0]).toBeGreaterThan(lost[1]);
    expect(lost[1]).toBeGreaterThan(THROWABLES.frag.damage * 0.4);
    expect(lost[2]).toBe(0);
    expect(near.ailing.buildup).toEqual({ fire: 0, ice: 0, acid: 0, electric: 0 });
    expect(w.patches).toHaveLength(0);
  });

  it('molotov: sets alight whoever it hits, and whoever walks into the fire later', () => {
    const w = field('molotov'), hit = stand(w, 'walker', 0, 9);
    toss(w, 0, 9);
    expect(hit.ailing.active.fire).toBeTruthy();
    const late = stand(w, 'walker', 0, 9);
    late.state = 'idle';
    let lit = false;
    for (let i = 0; i < 180 && !lit; i++) { late.x = 0; late.z = 9; run(w, {}, STEP); lit = !!late.ailing.active.fire; }
    expect(lit).toBe(true);
    run(w, {}, 9);
    expect(w.patches).toHaveLength(0);
  });

  it('molotov: its fire burns the player too', () => {
    const w = field('molotov');
    toss(w, 0, 4);
    w.player.x = 0; w.player.z = 4;
    const before = w.player.health + w.player.armor;
    run(w, {}, 1);
    expect(w.player.health + w.player.armor).toBeLessThan(before);
  });

  it('ice: the blast freezes, the frozen ground only slows at first and freezes in the end', () => {
    const w = field('ice'), hit = stand(w, 'walker', 0, 9);
    toss(w, 0, 9);
    expect(hit.ailing.active.ice).toBeTruthy();
    const late = stand(w, 'walker', 0, 9), hold = (s: number) => { for (let i = 0; i < s / STEP; i++) { late.x = 0; late.z = 9; run(w, {}, STEP); } };
    hold(0.6);
    const early = late.ailing.buildup.ice;
    expect(early).toBeGreaterThan(0);
    expect(late.ailing.active.ice).toBeFalsy();
    hold(0.6);
    expect(late.ailing.buildup.ice).toBeGreaterThan(early);
    let frozen = false;
    for (let i = 0; i < 40 && !frozen; i++) { hold(0.1); frozen = !!late.ailing.active.ice; }
    expect(frozen).toBe(true);
    // One tick on the ice is far less than the blast.
    expect(THROWABLES.ice.ground.elemental.ice * 5).toBeLessThan(THROWABLES.ice.elemental.ice);
  });

  it('ground shrinks away once its time is up', () => {
    const { lasts, fades, radius } = THROWABLES.ice.ground, at = (age: number) => patchRadius({ id: 1, kind: 'ice', x: 0, z: 0, age });
    expect(at(1)).toBeCloseTo(radius);
    expect(at(lasts + fades / 2)).toBeLessThan(radius);
    expect(at(lasts + fades)).toBe(0);
    expect(ZOMBIES.walker.health).toBeLessThan(THROWABLES.frag.damage);
  });
});
