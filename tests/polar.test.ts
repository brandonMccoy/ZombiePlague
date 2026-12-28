import { describe, expect, it } from 'vitest';
import { bossName, hasBoss } from '../src/data/level';
import { PLAYER } from '../src/data/player';
import { BEAR, BEAR_ATTACKS, BEAR_CRASH, BEAR_DEATH, BEAR_SCENE, FLOES, PLATES, type BearAct } from '../src/data/polar';
import { HOP, into, middle, outside, POOL, RINK, SLAB_MIDDLES, SLABS, toEdge } from '../src/data/rink';
import { ahead, apart, toward } from '../src/sim/ringmaster';
import { NO_INPUT, World, type GameEvent, type PlayerInput } from '../src/sim/world';
import { bout, STAGE, wet } from './polarfight';

const STEP = 1 / 60;
type Hold = () => Partial<PlayerInput> | void;
function until(w: World, done: () => boolean, most = 30, each?: Hold): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < most * 60 && !done(); i++) { w.step({ ...NO_INPUT, ...(each?.() ?? {}) }, STEP); all.push(...w.drainEvents()); }
  return all;
}
const place = (w: World, x: number, z: number) => { w.player.x = x; w.player.z = z; w.player.vx = w.player.vz = 0; };
const types = (all: GameEvent[]) => all.map((e) => e.type);
const hit = (w: World, damage: number, fire = 0) => w.harmBoss(w.bear!.zombie, damage, fire ? { fire } : {});
const hurt = (all: GameEvent[]) => all.some((e) => e.type === 'playerHurt');
const safe = (w: World) => { w.player.health = 100; w.player.invulnerable = Infinity; };
/** In one of the four parts, with a player who cannot be hurt unless asked. */
function meet(anger = 0, seed = 3): World {
  const w = new World(STAGE, seed, null, true);
  until(w, () => w.bear?.phase === 'fight', 30, () => safe(w));
  const r = w.bear!;
  if (anger > 0) until(w, () => r.broken && r.crash < 0, 90, () => { safe(w); hit(w, 400); });
  if (anger > 2) until(w, () => r.anger === 3 && r.act === 'move', 90, () => { safe(w); if (r.anger < 3) hit(w, 400); });
  expect(r.anger).toBe(anger);
  return w;
}
const awaits = (w: World, act: BearAct, part = 'windup', each?: Hold) => {
  const r = w.bear!, seen = until(w, () => r.act === act && r.actPhase === part, 120, () => { safe(w); return each?.(); });
  expect(r.act, act).toBe(act);
  return seen;
};

describe('the pool of the polar bear', () => {
  it('is made of shapes that know their inside', () => {
    for (const s of [POOL, ...SLABS]) { const m = middle(s); expect(outside(s, m.x, m.z)).toBeLessThan(-1.5); expect(outside(s, m.x + 60, m.z)).toBeGreaterThan(20); }
    for (const s of SLABS) for (const [x, z] of s) expect(outside(POOL, x, z)).toBeLessThan(0);
    const q = into(POOL, 40, 40, 1);
    expect(outside(POOL, q.x, q.z)).toBeCloseTo(-1, 1);
    expect(toEdge(POOL, 0, 0, 1, 0)).toBeCloseTo(18, 3);
  });
  it('has slabs that do not touch, and an iceberg stands wholly on one or falls with the ice', () => {
    SLABS.forEach((a, i) => SLABS.forEach((b, k) => { if (i !== k) for (const [x, z] of a) expect(outside(b, x, z), `${i} ${k}`).toBeGreaterThan(0.4); }));
    for (const b of RINK.bergs) expect(Math.min(...SLABS.map((s) => outside(s, b.x, b.z)))).toBeLessThan(-RINK.berg * 0.8);
  });
  it('can be crossed from every slab to every other by jumping', () => {
    const w = meet(2), r = w.bear!, seen = new Set([0]), todo = [0];
    while (todo.length) {
      const i = todo.pop()!, m = SLAB_MIDDLES[i];
      for (let a = 0; a < 32; a++) {
        const dx = Math.sin((a / 32) * Math.PI * 2), dz = Math.cos((a / 32) * Math.PI * 2), far = Math.max(0, toEdge(SLABS[i], m.x, m.z, dx, dz) - 0.5);
        place(w, m.x + dx * far, m.z + dz * far);
        const to = r.hop(dx, dz);
        if (to) { const k = r.slabAt(to); expect(k).not.toBe(i); if (!seen.has(k)) { seen.add(k); todo.push(k); } }
      }
    }
    expect(seen.size).toBe(SLABS.length);
  });
});

describe('the boss of the zoo', () => {
  it('is a boss like any other', () => { expect(hasBoss(STAGE)).toBe(true); expect(bossName(STAGE)).toBe('Snowflake'); });

  it('shuts the way in behind the player and saves a checkpoint', () => {
    const w = new World(STAGE, 1), all = until(w, () => !!w.bear, 12, () => ({ moveX: 1 }));
    expect(types(all)).toContain('rinkShuts');
    expect(types(all).filter((t) => t === 'checkpoint')).toHaveLength(2);
    expect(w.gates.way).not.toBeNull();
  });

  it('holds the player while the lion is taken, then comes up under whoever stays', () => {
    const w = new World(STAGE, 1, null, true);
    until(w, () => !!w.bear);
    const p = w.player, at = { x: p.x, z: p.z }, r = w.bear!;
    const all = until(w, () => r.time > BEAR_SCENE.free, 20, () => ({ moveX: 1 }));
    expect(apart(p, at)).toBeLessThan(0.6);
    expect(all.flatMap((e) => (e.type === 'bearScene' ? [e.beat] : []))).toEqual(['roars', 'leaps', 'paw', 'slams', 'bites', 'under', 'quiet', 'cracks', 'free']);
    expect(hurt(until(w, () => r.phase === 'fight', 5))).toBe(true);
  });
  it('misses somebody who runs, and the opening can be cut short', () => {
    const w = new World(STAGE, 1, null, true);
    until(w, () => !!w.bear);
    const all = until(w, () => w.bear!.phase === 'fight', 20, () => ({ dodge: true, moveX: 1 }));
    expect(hurt(all)).toBe(false);
    expect(w.bear!.lion.state).toBe('jaws');
  });

  it('dives, glides after the player and bursts up where they stop', () => {
    const w = meet(), r = w.bear!;
    awaits(w, 'dive');
    until(w, () => r.under);
    expect(r.under).toBe(true);
    const all = until(w, () => !r.under, 8);
    expect(types(all)).toContain('iceBulges');
    expect(types(all)).toContain('bearBursts');
    expect(apart(r, w.player)).toBeLessThan(BEAR_ATTACKS.dive.radius);
  });
  it('freezes whoever stands in his breath, not whoever stands behind an iceberg, and smashes that one', () => {
    for (const covered of [false, true]) {
      const w = meet(0, 5), r = w.bear!, b = r.bergs[2];
      awaits(w, 'breath', 'windup');
      const hold = () => { w.player.health = 100; w.player.invulnerable = 0; if (covered) { const o = ahead(b, toward(r, b), 2); place(w, o.x, o.z); } else { const o = ahead(r, r.way, 7); place(w, o.x, o.z); for (const c of r.bergs) if (apart(c, w.player) < 3) c.up = false; } };
      const all = until(w, () => r.act !== 'breath', 8, hold);
      expect(hurt(all), String(covered)).toBe(!covered);
      if (covered) { until(w, () => !b.up, 8, () => safe(w)); expect(b.up).toBe(false); }
    }
  });
  it('slides past somebody who dodges late, into the wall, and lies there stunned', () => {
    const w = meet(), r = w.bear!, hold = () => { safe(w); if (r.act === 'move') place(w, r.x > 0 ? -10 : 10, 3.2); };
    const all = until(w, () => r.act === 'stunned', 120, () => { hold(); const { lane } = r; if (lane && r.actPhase === 'hit' && apart(r, w.player) < 5.5) return { dodge: true, moveZ: 1 }; });
    expect(r.act).toBe('stunned');
    expect(types(all)).toContain('bearCrashes');
    const was = r.zombie.health; hit(w, 100);
    expect(was - r.zombie.health).toBeCloseTo(150, 0);
  });

  it('loses his armor hit by hit, and three times as fast to fire', () => {
    const count = (fire: number) => { const w = meet(), r = w.bear!; let n = 0; while (r.bared < 2 && n++ < 100) hit(w, fire ? 0 : 50, fire ? 50 / 1.6 : 0); return n; };
    expect(count(50)).toBeLessThan(count(0) / 2);
    const w = meet(), was = w.bear!.zombie.health; hit(w, 100);
    expect(was - w.bear!.zombie.health).toBeCloseTo(100 * (1 - PLATES.keeps), 0);
  });

  it('brings the train down on himself when he is baited into the bridge', () => {
    const w = meet(), r = w.bear!;
    until(w, () => r.share < BEAR.loose - 0.01, 5, () => { safe(w); hit(w, 100); });
    const share = () => r.share;
    // He slides north, and the player steps out from before a trestle.
    until(w, () => r.crash >= 0, 200, () => {
      safe(w); const t = r.at(RINK.trestles[1]);
      if (r.act === 'move' && !r.under) { place(w, t.x, t.z + 2.2); if (apart(r, w.player) < 7) { r.x = t.x; r.z = t.z + 13; } }
      if (r.act === 'slide' && r.actPhase === 'hit' && apart(r, w.player) < 6) return { dodge: true, moveX: 1 };
    });
    expect(r.crash).toBeGreaterThanOrEqual(0);
    expect(r.caught).toBe(true);
    place(w, 0, 6);
    const was = share(), all = until(w, () => r.crash < 0, 12, () => safe(w));
    expect(was - share()).toBeGreaterThan(BEAR_CRASH.harms * 0.9);
    expect(all.flatMap((e) => (e.type === 'crashBeat' ? [e.beat] : []))).toEqual(['whistle', 'sags', 'comes', 'meets', 'cracks', 'breaks']);
    expect(r.broken).toBe(true);
    expect(wet(w)).toBeLessThan(0);
  });
  it('breaks the bridge himself if nobody baits him, and the train misses him', () => {
    const w = meet(), r = w.bear!;
    const all = until(w, () => r.broken, 90, () => { safe(w); hit(w, 300); });
    expect(all.some((e) => e.type === 'crashBeat' && e.beat === 'gives' && !e.caught)).toBe(true);
    expect(r.share).toBeCloseTo(BEAR.breaks, 2);
  });

  it('never lets the player into the water, however they walk and roll', () => {
    for (const seed of [3, 4]) {
      const w = meet(2, seed), r = w.bear!, p = w.player; let worst = -Infinity, hops = 0, way = 0;
      for (let i = 0; i < 60 * 70; i++) {
        safe(w); if (i % 40 === 0) way = w.rng() * Math.PI * 2;
        if (i === 60 * 35) hit(w, 1e5);
        w.step({ ...NO_INPUT, moveX: Math.sin(way), moveZ: Math.cos(way), dodge: i % 50 === 0 }, STEP);
        for (const e of w.drainEvents()) if (e.type === 'playerLeaps') { hops++; expect(Math.min(...r.standing.map((k) => outside(SLABS[k], e.x1, e.z1)))).toBeLessThan(0.05); }
        if (!p.roll?.leap) worst = Math.max(worst, wet(w));
      }
      expect(worst).toBeLessThan(0);
      expect(hops).toBeGreaterThan(10);
      expect(r.standing.length).toBeGreaterThanOrEqual(FLOES[1]);
    }
  });
  it('walks to the edge and stops, rolls away from it, and jumps over it', () => {
    const w = meet(2), r = w.bear!, m = SLAB_MIDDLES[2];
    place(w, m.x, m.z);
    until(w, () => false, 1.5, () => { safe(w); return { moveX: 1 }; });
    expect(r.slabAt(w.player)).toBe(2);
    expect(wet(w)).toBeGreaterThan(-PLAYER.radius);
    const all = until(w, () => !w.player.roll, 1, (() => { let first = true; return () => { safe(w); const dodge = first; first = false; return { moveX: 1, dodge }; }; })());
    void all;
    until(w, () => r.slabAt(w.player) !== 2, 1.5, () => { safe(w); return { moveX: 1, dodge: true }; });
    until(w, () => !w.player.roll, 2, () => safe(w));
    expect(r.slabAt(w.player)).toBe(3);
    expect(HOP.near).toBeGreaterThan(0);
  });
  it('comes up through the slab the player is on, and throws them to another', () => {
    const w = meet(2), r = w.bear!;
    awaits(w, 'burst');
    const { slab } = r;
    until(w, () => r.smashed[slab], 5, () => safe(w));
    until(w, () => !w.player.roll, 3, () => safe(w));
    expect(r.smashed[slab]).toBe(true);
    expect(wet(w)).toBeLessThan(0);
  });

  it('rages at the end, bare and with fewer slabs', () => {
    const w = meet(3), r = w.bear!;
    expect(r.bared).toBe(PLATES.many);
    expect(r.standing.length).toBeLessThanOrEqual(FLOES[1] + 2);
    const all = until(w, () => r.rings.length > 0, 90, () => safe(w));
    expect(types(all)).toContain('iceRing');
  });

  it('dies against the glass, and the flood takes the player out and beats the level', () => {
    const w = meet(3), r = w.bear!;
    w.player.invulnerable = 0;
    until(w, () => !r.alive, 60, () => { w.player.health = 100; hit(w, 900); });
    expect(r.alive).toBe(false);
    expect(w.beaten).toBe(false);
    until(w, () => r.deadFor > BEAR_DEATH.still - 0.1, 10);
    expect(w.cardsWait).toBe(true);
    until(w, () => r.phase === 'dead' && !w.cardsWait, 2);
    expect(apart(r, r.at(RINK.rest))).toBeLessThan(0.3);
    const z = w.player.z, all = until(w, () => w.beaten, 12);
    expect(all.flatMap((e) => (e.type === 'bearBeat' ? [e.beat] : []))).toEqual(['bursts', 'takes']);
    expect(w.beaten).toBe(true);
    expect(w.player.z - z).toBeGreaterThan(18);
  });

  it('is won by somebody who heeds the warnings', () => {
    const o = bout(2, 'rifle', 0.9);
    expect(o.won, JSON.stringify(o)).toBe(true);
    expect(o.seconds).toBeGreaterThan(70);
  }, 30000);
});
