import { describe, expect, it } from 'vitest';
import { AILMENTS } from '../src/data/elements';
import { LEVEL, type LevelDef, type PropPlacement } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { PROPS, shocking } from '../src/data/props';
import { WAY_OUT } from '../src/data/wayout';
import { ZOMBIES, type ZombieDef, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo } from '../src/sim/collision';
import { live, NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const STEP = 1 / 60, KINDS = (Object.keys(ZOMBIES) as ZombieId[]).filter((k) => !(ZOMBIES[k] as ZombieDef).boss), // A boss has rules of its own, see boss.test.ts.
  { radius, below } = shocking('powerunit')!, { health } = PROPS.powerunit.harm;
const EMPTY: LevelDef = { ...LEVEL, start: { x: 0, z: 0, facing: 90 }, buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [] };
const street = (props: PropPlacement[], more: Partial<LevelDef> = {}) => new World({ ...EMPTY, props, ...more }, 5);
function run(w: World, input: Partial<PlayerInput>, seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) { w.step({ ...NO_INPUT, ...input }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;
const hurt = (w: World, amount: number) => w['harmObject'](w.objects[0], {}, 1, amount);
function stand(w: World, kind: ZombieId, x: number, z: number) { const o = w.addZombie(kind, x, z, 'idle'); o.health = 1e6; return o; }

describe('power unit', () => {
  it('takes several bullets to break open, and more to blow up', () => {
    const w = street([{ prop: 'powerunit', x: 10, z: 0 }]), z = stand(w, 'walker', 10, 2.4);
    z.pace = 0;
    run(w, { fire: true }, STEP);
    expect([w.objects[0].health, live(w.objects[0])]).toEqual([health - 18, false]);
    run(w, {}, 1);
    expect(z.health).toBe(1e6);
    const events: GameEvent[] = [];
    for (let i = 0; i < 40 && w.objects.length; i++) events.push(...run(w, { fire: i % 2 === 0 }, 0.15));
    expect([count(events, 'shorted'), count(events, 'detonated')]).toEqual([1, 1]);
    expect(count(events, 'zapped')).toBeGreaterThan(0);
  });

  it('strikes only those in reach and in sight, and not before it breaks', () => {
    const w = street([{ prop: 'powerunit', x: 20, z: 0 }], { buildings: [{ x0: 17, z0: -1, x1: 18, z1: 1, h: 3, color: 0 }] });
    const near = stand(w, 'walker', 20, 2), far = stand(w, 'walker', 20, -radius - 1), behind = stand(w, 'walker', 16.8, 0);
    for (const z of [near, far, behind]) z.pace = 0;
    expect(count(run(w, {}, 1), 'zapped')).toBe(0);
    hurt(w, health * (1 - below) + 1);
    run(w, {}, 0.5);
    expect(near.health).toBeLessThan(1e6);
    expect([far.health, behind.health]).toEqual([1e6, 1e6]);
  });

  it('electrocutes a player who stays close, but not one who leaves at once or rolls', () => {
    const near = () => { const w = street([{ prop: 'powerunit', x: 2, z: 0 }]); hurt(w, health * 0.5); return w; };
    const stays = near(), events = run(stays, {}, 3);
    expect(events.some((e) => e.type === 'afflicted' && e.who === 'player' && e.element === 'electric')).toBe(true);
    expect(stays.player.dead).toBe(false);
    const leaves = near();
    run(leaves, { moveX: -1 }, 3);
    expect([leaves.player.ailing.active.electric, leaves.player.health > 80]).toEqual([undefined, true]);
    const rolls = near();
    rolls.step({ ...NO_INPUT, dodge: true, moveX: -1 }, STEP);
    run(rolls, {}, 0.4);
    expect(rolls.player.health).toBe(100);
  });

  it('lets the player go between two shocks for long enough to get away', () => {
    const w = street([{ prop: 'powerunit', x: 2, z: 0 }]);
    hurt(w, health * 0.5);
    for (let i = 0; i < 600 && !w.player.ailing.active.electric; i++) run(w, {}, STEP);
    for (let i = 0; i < 600 && w.player.ailing.active.electric; i++) run(w, {}, STEP);
    run(w, { moveX: -1 }, 1.5);
    expect(w.player.ailing.active.electric).toBeUndefined();
    expect(w.player.x).toBeLessThan(-radius);
  });

  it('is broken open by a barrel beside it, and its own blast sets off barrels', () => {
    const w = street([{ prop: 'powerunit', x: 20, z: 0 }, { prop: 'barrel', x: 20, z: 2.4 }]);
    w.objects[1].fuse = 0;
    run(w, {}, 0.5);
    expect(live(w.objects[0])).toBe(true);
    const o = street([{ prop: 'powerunit', x: 20, z: 0 }, { prop: 'barrel', x: 20, z: 4 }]);
    hurt(o, 1e4);
    expect(count(run(o, {}, 1), 'detonated')).toBe(2);
  });

  it('leaves ruins that stop bodies but not bullets', () => {
    const w = street([{ prop: 'powerunit', x: 6, z: 0 }]);
    hurt(w, 1e4);
    run(w, {}, 0.1);
    expect(w.nav.isOpen(6, 0)).toBe(false);
    const z = stand(w, 'walker', 9, 0);
    z.pace = 0;
    run(w, { fire: true }, STEP);
    expect(z.health).toBeLessThan(1e6);
  });
});

describe('electrocution', () => {
  // A glutton never moves anyway.
  it.each(KINDS.filter((k) => k !== 'glutton'))('paralyzes a %s until it wears off', (kind) => {
    const w = new World(EMPTY), z = w.addZombie(kind, 14, 0);
    z.health = 1e6; if (kind === 'chimp') z.height = 0; // Down from where it sits, or it would wait for the player there.
    run(w, {}, 0.3);
    w['damageZombie'](z, 0, 0, 0, null, { electric: 1000 });
    const { x, heading } = z;
    run(w, {}, AILMENTS.electric.seconds - 0.1);
    expect([z.x, z.heading]).toEqual([x, heading]);
    // More current meanwhile does not hold it any longer.
    w['damageZombie'](z, 0, 0, 0, null, { electric: 1000 });
    // A courier has tipped over with his bike, and has to get up first.
    run(w, {}, kind === 'courier' ? 3.5 : 0.6);
    // Those who throw stay where they are, the clown car stops to let its clowns out, a rhino turns before it runs, and so much current brings a stilt walker down.
    if (['strongman', 'knives', 'balloons', 'clowncar', 'stilts', 'rhino'].includes(kind)) { const look = () => [z.x, z.z, z.state, z.clowns].join(), was = look(); let acts = false; for (let t = 0; t < 6; t += 0.1) { run(w, {}, 0.1); acts ||= look() !== was; } expect(acts).toBe(true); return; }
    expect(z.x).toBeLessThan(x);
  });

  it('breaks off a blow, and drops a leaping dog', () => {
    const w = new World(EMPTY), brute = w.addZombie('brute', 1.3, 0), dog = w.addZombie('dog', 0, 8);
    run(w, {}, 0.1);
    expect(brute.state).toBe('windup');
    dog.state = 'leap'; dog.timer = 0.3;
    for (const z of [brute, dog]) { z.health = 1e6; w['inflictZombie'](z, 'electric', 0, 2); }
    expect([brute.state, dog.state]).toEqual(['chase', 'recover']);
    run(w, {}, 1.9);
    expect(w.player.health).toBe(100);
  });

  it('leaves the player unable to walk, turn, shoot or roll', () => {
    const w = new World(EMPTY);
    w.damagePlayer(0, { electric: PLAYER.tolerance }, true);
    const { x, z, heading } = w.player, all = { moveZ: 1, aimZ: -1, fire: true, dodge: true };
    const events = run(w, all, AILMENTS.electric.seconds - 0.1);
    expect([w.player.x, w.player.z, w.player.heading]).toEqual([x, z, heading]);
    expect(events.some((e) => e.type === 'shot' || e.type === 'dodge')).toBe(false);
    run(w, { moveZ: 1 }, 1);
    expect(w.player.z).toBeGreaterThan(z + 1);
  });
});

it.each([['city', LEVEL], ['way out', WAY_OUT]] as const)('power units in the %s stand clear of everything but a wall', (_, level) => {
  const units = level.props.filter((o) => o.prop === 'powerunit'), props = buildColliders({ ...level, buildings: [] }).slice(0, -4), bad: string[] = [];
  expect(units.length).toBeGreaterThan(4);
  for (const u of units) {
    const near = (list: readonly { x: number; z: number }[], gap: number) => list.some((t) => Math.hypot(t.x - u.x, t.z - u.z) < gap);
    if (props.some((c) => (c.x !== u.x || c.z !== u.z) && distanceTo(c, u.x, u.z) < 2.3) || near([...level.items, ...level.weapons, ...level.throwables], 1.8) || near(level.zombies, 1.5) || near([level.start], 12) || near(level.spawns, 2.5)) bad.push(`${u.x}, ${u.z}`);
  }
  expect(bad).toEqual([]);
});
