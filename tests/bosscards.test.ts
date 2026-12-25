import { describe, expect, it } from 'vitest';
import { FOREST } from '../src/data/forest';
import { UPGRADES } from '../src/data/upgrades';
import { BossCards, type BossPart } from '../src/sim/bosscards';
import { makeRng } from '../src/sim/math';
import { makeOffer } from '../src/sim/offers';
import { Progression } from '../src/sim/progression';
import { NO_INPUT, World } from '../src/sim/world';

const BOSS = UPGRADES.filter((u) => u.boss);
const having = (picks: Record<string, number>) => {
  const xp = new Progression();
  for (const [id, n] of Object.entries(picks)) for (let i = 0; i < n; i++) xp.take(UPGRADES.find((u) => u.id === id)!);
  return new BossCards({ progression: xp });
};
const head = (id = 1, health = 1000): BossPart => ({ id, health, full: 1000 });
describe('cards against bosses', () => {
  it('say so on the card without naming parts that only one boss has, and change nothing until one is taken', () => {
    for (const u of BOSS) {
      expect(u.text.toLowerCase(), u.id).toContain('boss');
      expect(u.text.toLowerCase(), u.id).not.toContain('head');
    }
    const c = having({});
    c.dodged();
    expect([c.power(head(1, 10), 'gun'), c.power(head(), 'throwable'), c.buildup(), c.taken()]).toEqual([1, 1, 1, 1]);
  });

  it('Giant Slayer helps with everything, Heavy Ordnance only with throwables', () => {
    const c = having({ giant_slayer: 2, heavy_ordnance: 1 });
    expect(c.power(head(), 'gun')).toBeCloseTo(1.3);
    expect(c.power(head(), 'other')).toBeCloseTo(1.3);
    expect(c.power(head(), 'throwable')).toBeCloseTo(2.05);
  });

  it('Braced and Open Sores add up, and Braced never makes anyone immune', () => {
    const c = having({ braced: 3, open_sores: 2 });
    expect(c.taken()).toBeCloseTo(0.64);
    expect(c.buildup()).toBeCloseTo(1.8);
  });

  it('Counterpunch lasts 3 seconds from the last dodge', () => {
    const c = having({ counterpunch: 1 });
    c.dodged(); c.update(2); c.dodged(); c.update(2.9);
    expect(c.power(head(), 'gun')).toBeCloseTo(1.4);
    c.update(0.2);
    expect(c.power(head(), 'gun')).toBe(1);
  });

  it('Killing Blow waits until the whole boss is weak, whichever part is hit', () => {
    const c = having({ killing_blow: 1 });
    c.hurt(1000, 3000);
    expect(c.power(head(2, 1), 'gun')).toBe(1);
    c.hurt(1101, 3000);
    expect(c.power(head(2, 899), 'gun')).toBeCloseTo(1.6);
    // A boss that is all one piece.
    const one = having({ killing_blow: 2 });
    one.hurt(690, 1000);
    expect(one.power(head(1, 310), 'gun')).toBe(1);
    one.hurt(20, 1000);
    expect(one.power(head(1, 290), 'gun')).toBeCloseTo(2.2);
  });

  it('Blood Supply counts every quarter of the whole boss once', () => {
    const c = having({ blood_supply: 1 }), all = [100, 700, 700, 900, 600, 50].map((n) => c.hurt(n, 3000));
    expect(all).toEqual([0, 1, 1, 1, 1, 0]);
    c.reset();
    expect(Array.from({ length: 30 }, () => c.hurt(100, 3000)).reduce((a, b) => a + b)).toBe(4);
  });
});

describe('offers in a level with a boss', () => {
  const deal = (seed: number, boss: boolean, stacks = (_: string) => 0, level = 12) => makeOffer({ level, stacks, weapons: ['pistol'], declined: new Set(), boss }, makeRng(seed));
  it('end with one card against bosses, and other levels have none', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) {
      const cards = deal(seed, true);
      expect(cards.map((c) => !!c!.boss)).toEqual([false, false, true]);
      seen.add(cards[2]!.id);
      expect(deal(seed, false).some((c) => c!.boss)).toBe(false);
    }
    expect(seen.size).toBe(BOSS.length);
  });
  it('go back to the usual cards once every boss card is owned', () => {
    const cards = deal(3, true, (id) => (BOSS.some((u) => u.id === id) ? 9 : 0));
    expect(cards.every((c) => c && !c.boss)).toBe(true);
  });
});

describe('cards in the fight on the bridge', () => {
  /** The fight itself, with some cards already taken. The player cannot die, but does feel every blow. */
  const fight = (picks: Record<string, number>) => {
    const w = new World(FOREST);
    for (const [id, n] of Object.entries(picks)) for (let i = 0; i < n; i++) w.progression.take(UPGRADES.find((u) => u.id === id)!);
    w.zombies = [];
    w.player.x = FOREST.boss!.x + 40;
    for (let i = 0; i < 60 * 20 && w.boss?.phase !== 'fight'; i++) { w.player.health = 100; w.step({ ...NO_INPUT }, 1 / 60); }
    expect(w.boss?.phase).toBe('fight');
    w.player.health = 50;
    return w;
  };
  /** Health the first head loses to one hit. */
  const hit = (w: World, weapon: 'pistol' | null, damage = 10) => {
    const z = w.boss!.heads[0].zombie, before = z.health;
    w['damageZombie'](z, damage, 0, 0, weapon);
    return before - z.health;
  };

  it('do more damage to a head, and none to anything else', () => {
    const plain = fight({}), w = fight({ giant_slayer: 2 });
    expect(hit(w, 'pistol') / hit(plain, 'pistol')).toBeCloseTo(1.3);
    const z = w.addZombie('brute', w.player.x + 4, w.player.z, 'idle'), before = z.health;
    w['damageZombie'](z, 10, 0, 0, 'pistol');
    expect(before - z.health).toBeCloseTo(10);
  });

  it('soften its blows and pay a dodge back', () => {
    const lost = (w: World) => { w.player.health = 100; w.player.armor = 0; w.player.invulnerable = 0; w.boss!.strike(20); return 100 - w.player.health; };
    expect(lost(fight({ braced: 2 })) / lost(fight({}))).toBeCloseTo(0.76);
    const w = fight({ counterpunch: 1 }), before = hit(w, 'pistol');
    w.step({ ...NO_INPUT, moveZ: 1, dodge: true }, 1 / 60);
    expect(w.player.roll).toBeTruthy();
    expect(w.boss!.strike(20)).toBe('missed');
    expect(hit(w, 'pistol') / before).toBeCloseTo(1.4);
  });

  it('Blood Supply heals at every quarter', () => {
    const w = fight({ blood_supply: 1 }), total = w.boss!.heads.reduce((sum, h) => sum + h.zombie.fullHealth, 0);
    hit(w, null, total * 0.2);
    expect(w.player.health).toBe(50);
    hit(w, null, total * 0.06);
    expect(w.player.health).toBe(75);
  });

  it('are dealt in this level', () => {
    const w = fight({});
    w.progression.addXp(w.progression.xpNeeded);
    w.openOffer();
    expect(w.offer!.map((c) => !!c?.boss)).toEqual([false, false, true]);
  });
});
