import { describe, expect, it } from 'vitest';
import { LEVEL, type LevelDef, type PropPlacement } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { PROPS, explosive, type ExplosiveId } from '../src/data/props';
import { ZOMBIES, type ZombieId } from '../src/data/zombies';
import { buildColliders, distanceTo, propCollider } from '../src/sim/collision';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';

const STEP = 1 / 60, KINDS: ExplosiveId[] = ['barrel', 'propane', 'fueldrum'];
const EMPTY: LevelDef = { ...LEVEL, start: { x: 0, z: 0, facing: 90 }, buildings: [], props: [], weapons: [], throwables: [], items: [], zombies: [], spawns: [] };
const street = (props: PropPlacement[], more: Partial<LevelDef> = {}) => new World({ ...EMPTY, props, ...more }, 5);
function run(w: World, input: Partial<PlayerInput>, seconds: number): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) { w.step({ ...NO_INPUT, ...input }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const bangs = (events: GameEvent[]) => events.filter((e) => e.type === 'detonated');
function stand(w: World, kind: ZombieId, x: number, z: number) { const o = w.addZombie(kind, x, z, 'idle'); o.health = 1e6; return o; }

describe('barrels, tanks and fuel drums', () => {
  it.each(KINDS)('one bullet sets off a %s, which then stands in nobody\'s way', (prop) => {
    const w = street([{ prop, x: 10, z: 0 }]);
    expect(w.nav.isOpen(10, 0)).toBe(false);
    const events = run(w, { fire: true }, STEP);
    expect(bangs(events)).toEqual([expect.objectContaining({ prop, x: 10, z: 0 })]);
    expect(w.objects).toHaveLength(0);
    expect(w.colliders).toHaveLength(4);
    expect(w.nav.isOpen(10, 0)).toBe(true);
    expect(bangs(run(w, { fire: true }, 1))).toHaveLength(0);
    expect(w.player.health).toBe(100);
  });

  it.each(KINDS)('a %s hurts the player and zombies nearby, less toward its edge', (prop) => {
    const { damage, radius } = explosive(prop)!, w = street([{ prop, x: 1.5, z: 0 }]), near = stand(w, 'walker', 2.6, 0), far = stand(w, 'walker', 1.5, radius), out = stand(w, 'walker', 1.5, -radius - 1);
    run(w, { fire: true }, STEP);
    const lost = [near, far, out].map((z) => 1e6 - z.health);
    expect(lost[0]).toBeGreaterThan(damage * 0.7);
    expect(lost[1]).toBeGreaterThan(0);
    expect(lost[1]).toBeLessThan(lost[0]);
    expect(lost[2]).toBe(0);
    expect(w.player.health).toBeLessThan(80);
    expect(w.player.dead).toBe(false);
  });

  it('does not reach through a wall', () => {
    const w = street([{ prop: 'propane', x: 0, z: 3 }], { buildings: [{ x0: 1, z0: 2, x1: 1.5, z1: 4, h: 3, color: 0 }] }), z = stand(w, 'walker', 2.5, 3);
    w.objects[0].fuse = 0;
    run(w, {}, STEP);
    expect(z.health).toBe(1e6);
  });

  it('sets off its neighbours one after another', () => {
    const w = street([0, 3, 6, 9].map((d) => ({ prop: 'barrel' as const, x: 12 + d, z: 0 })));
    const first = run(w, { fire: true }, STEP);
    expect(bangs(first)).toHaveLength(1);
    expect(bangs(run(w, {}, 1.5))).toHaveLength(3);
    expect(w.objects).toHaveLength(0);
  });

  it('goes off in the blast of a frag grenade', () => {
    const w = street([{ prop: 'barrel', x: 8, z: 0 }]);
    w['goOff']('frag', 10, 0);
    expect(bangs(run(w, {}, 0.5))).toHaveLength(1);
  });

  it('burns for a moment before it goes when set alight, and ignores ice', () => {
    const w = street([{ prop: 'barrel', x: 5.5, z: 0 }]);
    w['goOff']('ice', 5.5, 0);
    expect(bangs(run(w, {}, 3))).toHaveLength(0);
    w.giveWeapon('flamethrower');
    expect(bangs(run(w, { fire: true }, 0.2))).toHaveLength(0);
    expect(w.objects[0].ailing.active.fire ?? w.objects[0].ailing.buildup.fire).toBeTruthy();
    expect(bangs(run(w, { fire: true }, 2.5))).toHaveLength(1);
  });

  it('only a fuel drum leaves the ground on fire, which burns the player and zombies', () => {
    for (const prop of KINDS) {
      const w = street([{ prop, x: 10, z: 0 }]);
      run(w, { fire: true }, STEP);
      expect(w.patches).toHaveLength(prop === 'fueldrum' ? 1 : 0);
      if (prop !== 'fueldrum') continue;
      const z = stand(w, 'walker', 11, 0);
      w.player.x = 9;
      const hurt = run(w, {}, 1).filter((e) => e.type === 'playerHurt');
      expect(hurt.length).toBeGreaterThan(2);
      expect(hurt.every((e) => e.type === 'playerHurt' && e.slow === 'fire')).toBe(true);
      expect(z.health).toBeLessThan(1e6 - 5);
      w.player.x = -20; w.player.health = 100;
      const { lasts, fades } = explosive(prop)!.ground!;
      run(w, {}, lasts + fades);
      expect(w.patches).toHaveLength(0);
    }
  });

  it('helps the stick aim at a barrel out of reach, but at a zombie first', () => {
    const shot = (w: World) => { const e = run(w, { fire: true, aimAssist: true }, STEP).find((o) => o.type === 'shot'); return e?.type === 'shot' ? e.heading : NaN; };
    const at = (x: number, z: number) => Math.atan2(x, z);
    expect(shot(street([{ prop: 'propane', x: 12, z: 0.9 }]))).toBeCloseTo(at(12, 0.9));
    expect(shot(street([{ prop: 'propane', x: 4, z: 0.35 }]))).toBeCloseTo(Math.PI / 2);
    const w = street([{ prop: 'propane', x: 12, z: 0.5 }]);
    stand(w, 'walker', 12, -1);
    expect(shot(w)).toBeCloseTo(at(12, -1));
  });
});

describe('where they stand', () => {
  const placed = LEVEL.props.filter((p) => explosive(p.prop)), rest = buildColliders({ ...LEVEL, props: LEVEL.props.filter((p) => !explosive(p.prop)) });

  it('has all three kinds, away from the start, and in nothing else', () => {
    expect(new Set(placed.map((p) => p.prop)).size).toBe(3);
    for (const p of placed) {
      const r = PROPS[p.prop].size[0] / 2, name = `${p.prop} at ${p.x}, ${p.z}`;
      expect(Math.hypot(p.x - LEVEL.start.x, p.z - LEVEL.start.z), name).toBeGreaterThan(10);
      expect(Math.min(...rest.map((c) => distanceTo(c, p.x, p.z))), name).toBeGreaterThan(r);
      expect(Math.min(...placed.filter((o) => o !== p).map((o) => distanceTo(propCollider(o), p.x, p.z))), name).toBeGreaterThan(r);
      for (const t of [...LEVEL.weapons, ...LEVEL.items, ...LEVEL.throwables]) expect(Math.hypot(t.x - p.x, t.z - p.z), name).toBeGreaterThan(r + PLAYER.radius + 0.3);
      for (const t of LEVEL.zombies) expect(Math.hypot(t.x - p.x, t.z - p.z), name).toBeGreaterThan(r + ZOMBIES[t.zombie].radius);
    }
  });
});
