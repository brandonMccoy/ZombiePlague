import { describe, expect, it } from 'vitest';
import { HAUL, HAULER, HAULER_ATTACKS, HAULER_DEATH, HAULER_ENTRANCE } from '../src/data/hauler';
import { LEVELS } from '../src/data/levels';
import { PLAYER } from '../src/data/player';
import { WAY_OUT } from '../src/data/wayout';
import { NO_INPUT, World, puddleRadius, type GameEvent } from '../src/sim/world';
import { bout, EMPTY_LOT } from './haulerfight';

const STEP = 1 / 60, lot = WAY_OUT.lot!;
const run = (w: World, seconds: number, each: () => void = () => {}): GameEvent[] => { const out: GameEvent[] = []; for (let t = 0; t < seconds; t += STEP) { each(); w.step(NO_INPUT, STEP); out.push(...w.drainEvents()); } return out; };
const safe = (w: World) => () => { w.player.health = 100; };
/** Right before the first blow. */
function meet(seed = 1): World {
  const w = new World(EMPTY_LOT, seed, null, true);
  for (let i = 0; i < 900 && w.hauler?.phase !== 'fight'; i++) { w.player.health = 100; w.step(NO_INPUT, STEP); }
  w.drainEvents();
  return w;
}
const slay = (w: World) => w['damageZombie'](w.hauler!.zombie, 1e6, 0, 0, null);

describe('getting to the long hauler', () => {
  it('shuts the gate behind the player, saves a checkpoint, and drops him into the middle', () => {
    const w = new World(EMPTY_LOT);
    w.player.x = 41; w.player.z = -88;
    let events: GameEvent[] = [];
    for (let i = 0; i < 240 && !w.gates.way; i++) { w.step({ ...NO_INPUT, moveX: -1 }, STEP); events.push(...w.drainEvents()); }
    expect(events.filter((e) => e.type === 'checkpoint')).toEqual([{ type: 'checkpoint', again: false }]);
    expect(w.beaten).toBe(false);
    events = run(w, HAULER_ENTRANCE.waits + HAULER_ENTRANCE.shadow + HAULER_ENTRANCE.air + 0.1, safe(w));
    expect(events.some((e) => e.type === 'checkpoint' && e.again)).toBe(true);
    expect(events.find((e) => e.type === 'haulerLands')).toMatchObject({ x: lot.x, z: lot.z });
    // The way back is shut.
    for (let i = 0; i < 400; i++) { w.player.health = 100; w.player.invulnerable = 9; w.step({ ...NO_INPUT, moveX: 1 }, STEP); }
    expect(w.player.x).toBeLessThan(lot.way.x);
  });

  it('leaves no other zombie about, and lets none come', () => {
    const w = new World(WAY_OUT);
    w.player.x = 32; w.player.z = -88; w.player.invulnerable = 1e9;
    for (const [i, kind] of (['walker', 'runner', 'bloater', 'matron', 'brute', 'dog'] as const).entries()) w.addZombie(kind, 20 + i * 2, -84);
    run(w, HAULER_ENTRANCE.waits + 2.2, () => { w.player.invulnerable = 9; });
    expect(w.zombies.map((z) => z.kind)).toEqual(['hauler']);
    run(w, 20, () => { w.player.invulnerable = 9; if (w.zombies.length !== 1) throw new Error('Somebody came'); });
  });

  it('cannot be hurt before it lands', () => {
    const w = new World(EMPTY_LOT, 1, null, true);
    run(w, HAULER_ENTRANCE.waits + 1, safe(w));
    slay(w);
    expect(w.hauler!.alive).toBe(true);
    expect(w.hauler!.share).toBe(1);
  });

  it('offers cards against bosses in this level', () => {
    const w = new World(EMPTY_LOT);
    w.progression.addXp(500);
    w.openOffer();
    expect(w.offer!.some((c) => c?.boss)).toBe(true);
  });
});

describe('the fight', () => {
  it('leaves a gap to stand in between the limbs of a burst, at any distance out of its reach', () => {
    for (const many of HAULER_ATTACKS.burst.ways) for (let d = 4; d < 34; d += 0.5) {
      const aside = d * Math.sin(Math.PI / many);
      expect(aside, `${many} limbs at ${d} m`).toBeGreaterThan(HAULER_ATTACKS.burst.radius + PLAYER.radius + 0.2);
    }
  });

  it.each([4, 6, 9, 13])('hits whoever stands in the way of a burst from %i m, and nobody in a gap', (d) => {
    for (const between of [false, true]) {
      const w = meet(), h = w.hauler!, p = w.player;
      h.x = 13.5; h.z = -91;
      const a = Math.PI / 2;
      const hold = () => { p.x = h.x + Math.sin(a) * d; p.z = h.z + Math.cos(a) * d; p.health = 100; p.vx = p.vz = 0; w.puddles = []; };
      hold();
      h['begin']('burst');
      if (between) h.ways = h.ways.map((o) => o + Math.PI / h.ways.length);
      let hits = 0, left = 0;
      for (let t = 0; t < 4; t += STEP) { hold(); h['pause'] = 9; w.step(NO_INPUT, STEP); for (const e of w.drainEvents()) { if (e.type === 'limbStrikes') hits++; if (e.type === 'burstLaunch') left++; } }
      expect(left).toBe(1);
      expect(hits).toBe(between ? 0 : 1);
    }
  });

  it('throws limbs from a distance, swings from close by, and charges from afar', () => {
    const acts = (d: number) => {
      const w = meet(3), h = w.hauler!, seen = new Set<string>();
      run(w, 6, () => {
        w.player.health = 100; h['burstWait'] = 9;
        if (h.act === 'move') { h.x = 26 - d; h.z = -91; w.player.x = 26; w.player.z = -91; }
      }).forEach((e) => { if (e.type === 'haulerWindup') seen.add(e.act); });
      return [...seen];
    };
    expect(acts(2)).toEqual(['swing']);
    expect(acts(9)).toEqual(['throw']);
    expect(acts(20)).toContain('charge');
  });

  it('walks at anything between the speed of a walker and that of a runner', () => {
    const w = meet(), h = w.hauler!, speeds: number[] = [];
    run(w, 25, () => { w.player.health = 100; h['burstWait'] = h['throwWait'] = h['chargeWait'] = 9; h['pause'] = 9; h.x = 5; h.z = -91; w.player.x = 15; w.player.z = -91; speeds.push(h.speed); });
    expect(Math.min(...speeds.slice(120))).toBeLessThan(HAUL.walk + 0.4);
    expect(Math.max(...speeds)).toBeGreaterThan(HAUL.run - 0.6);
  });

  it('is rolled through without harm, limbs and all', () => {
    const w = meet(), h = w.hauler!, p = w.player;
    p.x = h.x + 5; p.z = h.z;
    h.limbs = [{ id: 1, x: p.x - 1.2, y: 1, z: p.z, heading: Math.PI / 2, spin: 0, glow: true, age: 0, gone: 0, far: 30, spent: false }];
    p.health = 100;
    w.step({ ...NO_INPUT, dodge: true, moveX: 0, moveZ: 0.0001 }, STEP);
    run(w, 0.4, () => { h['pause'] = 9; });
    expect(p.health).toBe(100);
  });

  it('gets angrier twice, with a roar each time', () => {
    const w = meet(), h = w.hauler!, roars: string[] = [];
    for (const share of [0.6, 0.3]) {
      h.zombie.health = HAULER.health * share;
      for (const e of run(w, 1, safe(w))) if (e.type === 'haulerRoar') roars.push(e.why);
    }
    expect(h.anger).toBe(2);
    expect(roars.filter((r) => r === 'anger')).toHaveLength(2);
  });

  it('never leaves so much acid that the lot is hard to cross', () => {
    const w = meet(5), h = w.hauler!, { roam } = lot;
    let worst = 0, i = 0, most = 0;
    run(w, 60, () => {
      w.player.health = 100;
      w.player.x = 13.5 + Math.sin(w.time * 0.5) * 12; w.player.z = -91 + Math.cos(w.time * 0.5) * 12;
      most = Math.max(most, w.puddles.length);
      if (i++ % 60) return;
      let wet = 0, all = 0;
      for (let x = roam.x0; x < roam.x1; x++) for (let z = roam.z0; z < roam.z1; z++) { all++; if (w.puddles.some((o) => Math.hypot(o.x - x, o.z - z) < puddleRadius(o) + PLAYER.radius)) wet++; }
      worst = Math.max(worst, wet / all);
    });
    expect(h.alive).toBe(true);
    expect(most).toBeGreaterThan(4); // But there is a trail.
    expect(worst).toBeLessThan(0.1);
  });

  it('can be won with a pistol, and is lost by someone who stands still', () => {
    expect([1, 2, 3].map((seed) => bout(seed, 'pistol', 0.7)).filter((b) => b.won).length).toBeGreaterThan(1);
    const w = meet();
    for (let i = 0; i < 3600 && !w.player.dead; i++) w.step(NO_INPUT, STEP);
    expect(w.player.dead).toBe(true);
  }, 60_000);
});

describe('his end', () => {
  it('wins the level at once, leaves the lump lying there, and opens the alley', () => {
    const w = meet(), h = w.hauler!, p = w.player;
    slay(w);
    expect(w.won).toBe(true);
    expect(w.beaten).toBe(false);
    const events = run(w, HAULER_DEATH.opens + 0.1);
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['haulerDied', 'haulerFell', 'lotOpens']));
    expect(events.filter((e) => e.type === 'playerHurt')).toEqual([]);
    expect(h.phase).toBe('dead');
    expect(w.hauler).toBe(h);
    p.x = -8; p.z = -90.5;
    for (let i = 0; i < 240 && !w.beaten; i++) w.step({ ...NO_INPUT, moveX: -1 }, STEP);
    expect(w.beaten).toBe(true);
  });

  it('keeps the alley shut until then', () => {
    const w = meet(), p = w.player;
    p.x = -8; p.z = -90.5;
    for (let i = 0; i < 60; i++) { p.health = 100; p.invulnerable = 9; w.step({ ...NO_INPUT, moveX: -1 }, STEP); }
    expect(p.x).toBeGreaterThan(lot.exit.x);
  });

  it('is the end of the first level', () => { expect(LEVELS[0].def.lot).toBe(lot); });
});
