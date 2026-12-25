import { describe, expect, it } from 'vitest';
import { BOSS, DEATH, type HeadId } from '../src/data/boss';
import { END, LANES, SECTION } from '../src/data/bridge';
import { FOREST } from '../src/data/forest';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { UPGRADES } from '../src/data/upgrades';
import { fight, USUAL } from './bossfight';

const FULL = 100, STEP = 1 / 60, EMPTY = { ...FOREST, zombies: [], spawns: [] };
const run = (w: World, seconds: number, input: Partial<PlayerInput> | (() => Partial<PlayerInput>) = {}): GameEvent[] => {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) { w.step({ ...NO_INPUT, ...(typeof input === 'function' ? input() : input) }, STEP); events.push(...w.drainEvents()); }
  return events;
};
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
/** A player who cannot be hurt walks on until the boss is there and has begun to fight. */
function meet(seed = 5, level = EMPTY): World {
  const w = new World(level, seed);
  w.player.x = w.span!.x + 31; w.player.z = w.span!.z;
  w.player.invulnerable = Infinity;
  for (let i = 0; i < 900 && w.boss?.phase !== 'fight'; i++) run(w, STEP, keepAway(w));
  expect(w.boss?.phase).toBe('fight');
  return w;
}
const keepAway = (w: World): Partial<PlayerInput> => ({ moveX: !w.boss || w.player.x - w.boss.x < 13 ? 1 : 0 });
const kill = (w: World, id: HeadId) => w['damageZombie'](w.boss!.heads.find((h) => h.id === id)!.zombie, 1e6, 0, 0, null);
/** Brings a head to the start of an act, with everything else held back. */
function make(w: World, id: HeadId, act: 'strike' | 'chomp' | 'vomit'): void {
  const b = w.boss!;
  b['pause'] = 99; b['lanes'] = []; b['charge'] = null; b['acidWait'] = 99; b['spit'] = [];
  for (const h of b.heads) { h.act = 'rest'; h.wait = 99; }
  b['begin'](b.heads.find((h) => h.id === id)!, act);
}
const clear = (w: World) => { for (const c of [...w.span!.cars]) w.span!.remove(c); for (const o of w.objects.filter((o) => o.loose)) w.clearObject(o); w.puddles = []; };

describe('explosions', () => {
  it.each([['frag', 400], ['molotov', 80], ['ice', 70]] as const)('a %s that goes off beside a head takes a good bite out of it', (kind, least) => {
    const w = meet(), z = w.boss!.heads[1].zombie, was = z.health;
    w['goOff'](kind, z.x + 2, z.z);
    expect(was - z.health).toBeGreaterThan(least);
  });

  it.each(['barrel', 'propane', 'fueldrum'] as const)('a %s that the boss runs into hurts the head that broke it', (prop) => {
    const w = meet(), b = w.boss!, z = b.heads[1].zombie;
    clear(w);
    const was = z.health;
    w.span!['stand'](prop, z.x + 3.4, z.z);
    run(w, 1.5, () => keepAway(w));
    expect(w.objects.some((o) => o.prop === prop && Math.abs(o.x - z.x) < 4 && o.loose)).toBe(false);
    expect(was - z.health).toBeGreaterThan(150);
  });

  it('do not wear it down before the fight begins, unless the player throws them', () => {
    const w = new World(EMPTY, 5);
    w.player.x = w.span!.x + 31; w.player.z = w.span!.z; w.player.invulnerable = Infinity;
    for (let i = 0; i < 900 && !w.boss; i++) run(w, STEP, keepAway(w));
    const z = w.boss!.heads[1].zombie;
    w.span!['stand']('barrel', z.x, z.z);
    run(w, 0.5);
    expect(w.boss!.phase).not.toBe('fight');
    expect(z.health).toBe(z.fullHealth);
    w['goOff']('frag', z.x, z.z);
    expect(z.health).toBeLessThan(z.fullHealth);
  });

  it('builds up ailments no faster than on others for the extra damage', () => {
    const w = meet(), z = w.boss!.heads[1].zombie;
    w['goOff']('ice', z.x + 2, z.z);
    expect(z.ailing.active.ice).toBeUndefined();
  });
});

describe('the checkpoint', () => {
  it('comes on the first step onto the bridge, and once more with the boss', () => {
    const w = new World(EMPTY, 5);
    w.player.x = w.span!.x - 3; w.player.z = w.span!.z; w.player.invulnerable = Infinity;
    expect(of(run(w, 0.2, { moveX: 1 }), 'checkpoint')).toHaveLength(0);
    expect(of(run(w, 2, { moveX: 1 }), 'checkpoint').map((e) => e.again)).toEqual([false]);
    expect(of(run(w, 10, () => keepAway(w)), 'checkpoint').map((e) => e.again)).toEqual([true]);
  });

  it('starts right before the boss, without a zombie about, and the fight goes on from there', () => {
    const w = new World(FOREST, 5, null, true);
    w.player.invulnerable = Infinity;
    expect(w.onSpan).toBe(true);
    expect(w.zombies).toHaveLength(0);
    expect(w.boss).toBeNull();
    for (let i = 0; i < 900 && w.boss?.phase !== 'fight'; i++) run(w, STEP, keepAway(w));
    expect(w.boss?.phase).toBe('fight');
    expect(w.zombies).toHaveLength(3);
  });
});

describe('the arrival', () => {
  it('comes from behind, at the entrance, once the player is well on the bridge', () => {
    const w = new World(EMPTY, 3);
    w.player.x = w.span!.x + 10; w.player.z = w.span!.z;
    run(w, 1);
    expect(w.boss).toBeNull();
    const events = run(w, 10, () => keepAway(w));
    expect(w.boss!.x).toBeLessThan(w.player.x);
    expect(of(events, 'bossRoar')[0].why).toBe('enter');
  });

  it('brings no other zombies, and leaves those of the woods behind', () => {
    const w = new World(FOREST, 3);
    w.player.x = w.span!.x - 6; w.player.z = w.span!.z; w.player.invulnerable = Infinity;
    for (let i = 0; i < 5; i++) w.addZombie('runner', w.span!.x - 14 - i, w.span!.z + i);
    for (let i = 0; i < 1500 && !w.boss; i++) run(w, STEP, { moveX: 1, moveZ: Math.sin(w.time * 1.2) });
    expect(w.boss).not.toBeNull();
    run(w, 25, () => { if (w.zombies.some((z) => z.kind !== 'colossus')) throw new Error(`${w.zombies.map((z) => `${z.kind} ${z.x.toFixed(0)}`)}`); return keepAway(w); });
    expect(w.zombies).toHaveLength(3);
  });
});

describe('the bridge', () => {
  it('goes on ahead of the player for as long as they walk, and is taken down behind', () => {
    const w = meet();
    for (let i = 0; i < 20; i++) {
      run(w, 4, { moveX: 1 });
      const { sections } = w.span!;
      expect(sections.at(-1)!.x + SECTION).toBeGreaterThan(w.player.x + 26);
      expect(sections[0].x).toBeLessThan(w.boss!.x - 12);
      expect(sections.length).toBeLessThan(7);
      for (let s = 1; s < sections.length; s++) expect(sections[s].x).toBe(sections[s - 1].x + SECTION);
    }
    expect(w.objects.filter((o) => o.loose).length).toBeLessThan(20);
    expect(w.colliders.length).toBeLessThan(new World(EMPTY).colliders.length + 40);
  }, 30_000);

  it('keeps cars in the middle of a lane, with a way past them', () => {
    const w = meet(8);
    w.player.x = w.boss!.x + 13;
    for (let i = 0; i < 8; i++) {
      for (const c of w.span!.cars) {
        expect(c.z).toBe(w.span!.z + LANES[c.lane]);
        const beside = w.span!.cars.filter((o) => !o.thrown && Math.abs(o.x - c.x) < 8);
        expect(new Set(beside.map((o) => o.lane)).size).toBeLessThan(3);
      }
      run(w, 3, { moveX: 1 });
    }
  });
});

describe('walking', () => {
  it('stalks close by, and charges back when left behind', () => {
    const w = meet(4);
    clear(w);
    run(w, 1);
    expect(w.boss!.speed).toBeLessThan(4);
    w.player.x = w.boss!.x + 30;
    const roars = of(run(w, 4), 'bossRoar');
    expect(roars.some((r) => r.why === 'charge')).toBe(true);
    expect(w.player.x - w.boss!.x).toBeLessThan(17);
  });

  it('never lets anyone past, and shakes the bridge with every step', () => {
    const w = meet(6), steps = of(run(w, 8, { moveX: -1 }), 'bossStep');
    expect(w.player.x).toBeGreaterThan(w.boss!.x + BOSS.chest);
    expect(steps.length).toBeGreaterThan(0);
  });
});

describe('the heads', () => {
  it.each([['top', 0], ['middle', 1], ['bottom', 2]] as const)('the %s one strikes its own third of the bridge and no other', (id, lane) => {
    for (let stands = 0; stands < 3; stands++) {
      const w = meet(7), p = w.player;
      clear(w); make(w, id, 'strike');
      p.x = w.boss!.x + 13; p.z = w.span!.z + LANES[stands]; p.invulnerable = 0;
      const before = p.health;
      run(w, 1.2);
      expect(p.health < before, `standing in lane ${stands}`).toBe(stands === lane);
    }
  });

  it('are dodged with a roll', () => {
    const w = meet(7), p = w.player;
    clear(w); make(w, 'middle', 'strike');
    p.x = w.boss!.x + 13; p.z = w.span!.z; p.invulnerable = 0;
    run(w, 0.86);
    run(w, STEP, { dodge: true, moveZ: 1 });
    run(w, 0.5);
    expect(p.health).toBe(FULL);
  });

  it('strike one at a time, each lane once', () => {
    const w = meet(9), b = w.boss!;
    clear(w); b['pause'] = 0; b['acidWait'] = 99;
    for (const h of b.heads) h.wait = 99;
    w.player.x = b.x + 14;
    const lanes = of(run(w, 6, () => { w.player.x = b.x + 14; return {}; }), 'bossHit').filter((e) => e.act === 'strike').slice(0, 3).map((e) => e.z);
    expect([...lanes].sort((a, c) => a - c)).toEqual(LANES.map((z) => w.span!.z + z));
  });

  it('bite whoever comes close', () => {
    const w = meet(7), p = w.player, b = w.boss!;
    clear(w); make(w, 'middle', 'strike'); b.heads[1].act = 'rest'; b.heads[1].wait = 0;
    p.x = b.x + BOSS.snout + 1.2; p.z = w.span!.z; p.invulnerable = 0;
    expect(of(run(w, 1), 'bossHit').some((e) => e.act === 'chomp')).toBe(true);
    expect(p.health).toBeLessThan(FULL);
  });

  it('spit a large pool of acid that burns whoever stays in it', () => {
    const w = meet(7), p = w.player;
    clear(w); make(w, 'top', 'vomit');
    p.x = w.boss!.x + 15; p.invulnerable = 0;
    const [lands] = of(run(w, 2.6), 'acidLands');
    expect(lands.radius).toBeGreaterThan(3.5);
    expect(p.health).toBeLessThan(FULL);
  });

  it('throw a car down its lane until it is far out of sight, and it hurts on the way', () => {
    for (const [lane, hurts] of [[1, true], [2, false]] as const) {
      const w = meet(7), p = w.player, b = w.boss!;
      clear(w); make(w, 'top', 'strike'); b.heads[0].act = 'rest';
      const car = w.span!.park({ id: 'red', length: 4.3, width: 1.9, height: 1.45 }, 1, b.x + BOSS.snout + 2.2);
      p.x = b.x + 18; p.z = w.span!.z + LANES[lane]; p.invulnerable = 0;
      const events = run(w, 1.8);
      expect(of(events, 'carFlipped').map((e) => e.id)).toContain(car.id);
      expect(p.health < FULL, `lane ${lane}`).toBe(hurts);
      expect(car.z).toBe(w.span!.z);
      run(w, 2.5);
      expect(w.span!.cars).not.toContain(car);
    }
  });

  it('are frozen alone, and their lane is safe meanwhile', () => {
    const w = meet(7), p = w.player, b = w.boss!, [top, middle] = b.heads;
    clear(w); make(w, 'middle', 'strike');
    w['damageZombie'](middle.zombie, 0, 0, 0, null, { ice: 1000 });
    expect(middle.zombie.ailing.active.ice).toBeTruthy();
    p.x = b.x + 13; p.z = w.span!.z; p.invulnerable = 0;
    expect(of(run(w, 1.5), 'bossHit').filter((e) => e.head === 'middle')).toEqual([]);
    expect(p.health).toBe(FULL);
    expect(top.zombie.ailing.active.ice).toBeFalsy();
  });

  it('pass current on to each other', () => {
    const w = meet(7), before = w.boss!.heads.map((h) => h.zombie.health);
    clear(w);
    w.progression.take(UPGRADES.find((u) => u.effect?.type === 'arcOnHit')!);
    w['arcFrom'](w.boss!.heads[0].zombie, 1);
    run(w, STEP);
    expect(w.boss!.heads.map((h, i) => h.zombie.health < before[i])).toEqual([false, true, true]);
  });
});

describe('its body', () => {
  it('breaks and sets off whatever it touches', () => {
    const w = meet(7), b = w.boss!;
    clear(w);
    w.span!['stand']('barrel', b.x + BOSS.snout + 1, w.span!.z);
    w.span!['stand']('crate', b.x + BOSS.snout + 1, w.span!.z + 6);
    const events = run(w, 5, () => { w.player.x = b.x + 17; return {}; });
    expect(of(events, 'detonated')).toHaveLength(1);
    expect(of(events, 'smashed')).toHaveLength(1);
  });

  it('treads on cars that no head has thrown', () => {
    const w = meet(7), b = w.boss!;
    clear(w);
    for (const h of b.heads) h.act = 'flip';
    w.span!.park({ id: 'red', length: 4.3, width: 1.9, height: 1.45 }, 0, b.x + 4);
    expect(of(run(w, 0.2), 'carCrushed')).toHaveLength(1);
  });
});

describe('the end', () => {
  it('needs all three heads, and beats the level at once', () => {
    const w = meet(7);
    kill(w, 'middle'); run(w, 0.5);
    expect(w.boss!.phase).toBe('fight');
    expect(w.won).toBe(false);
    kill(w, 'top'); run(w, 0.5); kill(w, 'bottom');
    expect(w.won).toBe(true);
    const events = w.drainEvents();
    expect(of(events, 'bossDied')).toHaveLength(1);
    expect(of(events, 'headBurst')[0].left).toBe(0);
  });

  it('leaves the body where it fell, and nothing can hurt the player any more', () => {
    const w = meet(7);
    w.player.invulnerable = 0;
    for (const id of ['top', 'middle', 'bottom'] as const) kill(w, id);
    const falls = of(run(w, DEATH.still + 1), 'bossFell'), at = w.boss!.x;
    expect(falls).toHaveLength(1);
    expect(w.boss!.phase).toBe('dead');
    run(w, 5, { moveX: -1 });
    expect(w.boss!.x).toBe(at);
    expect(w.player.x).toBeGreaterThan(at);
    expect(w.player.health).toBe(FULL);
    expect(w.zombies).toEqual([]);
  });

  it('only then ends the bridge, out of sight, and walking off it leaves the level', () => {
    const w = meet(7);
    run(w, 5, () => keepAway(w));
    expect(w.span!.end).toBeNull();
    for (const id of ['top', 'middle', 'bottom'] as const) kill(w, id);
    run(w, STEP);
    const { end } = w.span!;
    expect(end! - w.player.x).toBeGreaterThan(18);
    expect(end! - w.player.x).toBeLessThan(62);
    let walked = 0;
    for (; walked < 60 && !w.beaten; walked++) run(w, 1, () => ({ moveX: 1, moveZ: Math.sin(w.time * 0.8) }));
    expect(w.beaten).toBe(true);
    expect(w.player.x).toBeGreaterThan(end! + END.leave - 1);
  });
});

describe('the fight as a whole', () => {
  it('can be won with a pistol by someone who dodges most of it', () => {
    const goes = [1, 2, 3, 4, 5, 6].map((seed) => fight(seed, 'pistol', 0.85, USUAL));
    expect(goes.filter((g) => g.won).length).toBeGreaterThan(2);
    // Neither over at once nor a slog.
    for (const g of goes.filter((g) => g.won)) { expect(g.seconds).toBeGreaterThan(60); expect(g.seconds).toBeLessThan(240); }
  }, 120_000);

  it('hits hard: whoever never dodges dies', () => {
    expect(fight(2, 'pistol', 0).won).toBe(false);
  }, 60_000);
});
